import { json } from '@sveltejs/kit';
import { getClient, MODEL, buildWebSystemPrompt } from '$lib/server/assistant';
import { getPartsCatalogContext } from '$lib/server/catalog';
import { retrieveParts, formatCandidates, type RetrievedPart } from '$lib/server/retrieval';
import { logSuggestion } from '$lib/server/suggestions';
import { describePartImage, extractImages } from '$lib/server/vision';
import { preprocessImageBlocks } from '$lib/server/imaging';
import {
	analyzeMessage,
	fallbackAppMap,
	loadNlpUser,
	nlpPartsAsRetrieved,
	suggestedQuestions,
	type NlpResult
} from '$lib/server/nlp';
import {
	INJECTION_ANSWER,
	REPLY_MAX_TOKENS,
	isInjectionAttempt,
	latestUserText,
	sanitizeHistory,
	type Block
} from '$lib/server/chat-guard';
import { consumeChatQuota, getChatSettings } from '$lib/server/chat-settings';
import { redactionNotice } from '$lib/chat-safety';
import type { RequestHandler } from './$types';

const MAX_BODY_BYTES = 8 * 1024 * 1024;

const SAFE_PATH = /^\/[A-Za-z0-9/_\-?=&.%]*$/;

function textResponse(text: string, source: string, extra: Record<string, string> = {}, status = 200): Response {
	return new Response(text, {
		status,
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': 'no-store',
			'x-answer-source': source,
			'Access-Control-Expose-Headers': ['x-answer-source', ...Object.keys(extra)].join(', '),
			...extra
		}
	});
}

function safePath(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const path = value.slice(0, 300);
	return SAFE_PATH.test(path) ? path : null;
}

export const GET: RequestHandler = async ({ locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session?.user?.id) return json({ suggestions: [] }, { status: 401 });

	const user = await loadNlpUser(locals.supabase, session.user.id);
	return json(
		{ suggestions: suggestedQuestions(user) },
		{ headers: { 'Cache-Control': 'private, max-age=300' } }
	);
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const { session } = await locals.safeGetSession();
	const userId = session?.user?.id ?? null;
	if (!userId) return new Response('Please sign in to use the assistant.', { status: 401 });

	const declared = Number(request.headers.get('content-length') ?? 0);
	if (declared > MAX_BODY_BYTES) return new Response('That message is too large.', { status: 413 });

	let body: { messages?: unknown; sessionId?: unknown; path?: unknown };
	try {
		const raw = await request.text();
		if (raw.length > MAX_BODY_BYTES) return new Response('That message is too large.', { status: 413 });
		body = JSON.parse(raw);
	} catch {
		return new Response('Bad request', { status: 400 });
	}

	const { messages, imageError, removed } = sanitizeHistory(body?.messages);
	if (imageError) return textResponse(imageError, 'guard:image');
	if (!messages.length) return new Response('No messages', { status: 400 });

	const settings = await getChatSettings();
	const quota = await consumeChatQuota(userId, settings);
	if (!quota.allowed) return textResponse(quota.message, `limit:${quota.reason}`, {}, 429);

	const lastUser = [...messages].reverse().find((m) => m.role === 'user');
	const caption = latestUserText(messages);
	const privacyNote = redactionNotice(removed);
	const withNote = (text: string) => (privacyNote ? `${privacyNote}\n\n${text}` : text);

	if (isInjectionAttempt(caption)) {
		return textResponse(INJECTION_ANSWER, 'guard:policy');
	}

	const sessionId = typeof body.sessionId === 'string' ? body.sessionId.slice(0, 64) : null;
	const path = safePath(body.path);
	const hasImage = extractImages(lastUser?.content).length > 0;
	const nlpUser = await loadNlpUser(locals.supabase, userId);
	const canSeeDashboard = !!nlpUser?.allowed.includes('dashboard');

	let nlp: NlpResult | null = null;
	if (nlpUser && caption.trim()) {
		nlp = await analyzeMessage({
			message: caption,
			path,
			user: nlpUser,
			hasImage,
			contactEmail: settings.contactEmail
		});
	}

	if (nlp?.mode === 'direct' && nlp.answer) {
		return textResponse(withNote(nlp.answer), `nlp:${nlp.source ?? nlp.intent}`);
	}

	if (lastUser && Array.isArray(lastUser.content)) {
		lastUser.content = await preprocessImageBlocks(lastUser.content as Block[]);
	}

	const images = extractImages(lastUser?.content);
	const imageDescription = images.length ? await describePartImage(images, caption) : null;

	const queryText = [caption.trim(), imageDescription ?? ''].filter(Boolean).join(' ');

	const semantic = queryText ? await retrieveParts(queryText, 8) : [];
	const keyword = nlp ? nlpPartsAsRetrieved(nlp.parts) : [];

	let catalogueContext = '';
	const partsQuestion = images.length > 0 || !nlp || ['part_lookup', 'pricing'].includes(nlp.intent);
	if (semantic.length) catalogueContext = formatCandidates(semantic, { partNumbers: false });
	else if (!keyword.length && partsQuestion) catalogueContext = await getPartsCatalogContext();

	const appContext = nlp?.context || fallbackAppMap(nlpUser, path, settings.contactEmail);
	const system = [
		{
			type: 'text' as const,
			text: buildWebSystemPrompt({ contactEmail: settings.contactEmail, canSeeDashboard }),
			cache_control: { type: 'ephemeral' as const }
		},
		{ type: 'text' as const, text: (appContext + catalogueContext).trim() || 'No extra context.' }
	];

	const retrieved: RetrievedPart[] = semantic.length ? semantic : keyword;
	const suggestionId = retrieved.length ? crypto.randomUUID() : null;

	const stream = getClient().messages.stream({
		model: MODEL,
		max_tokens: REPLY_MAX_TOKENS,
		system,
		messages: messages as any
	});

	const encoder = new TextEncoder();
	const rs = new ReadableStream({
		async start(controller) {
			let full = '';
			try {
				if (privacyNote) controller.enqueue(encoder.encode(`${privacyNote}\n\n`));
				for await (const event of stream) {
					if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
						full += event.delta.text;
						controller.enqueue(encoder.encode(event.delta.text));
					}
				}
			} catch {
				controller.enqueue(encoder.encode('[Connection interrupted]'));
			} finally {
				controller.close();

				if (suggestionId && retrieved.length) {
					const haystack = full.toLowerCase();
					const named = [...retrieved]
						.sort((a, b) => b.name.length - a.name.length)
						.find((p) => p.name && haystack.includes(p.name.toLowerCase()));

					void logSuggestion({
						id: suggestionId,
						userId,
						sessionId,
						channel: 'web',
						queryText,
						retrieved,
						hasImage: images.length > 0,
						imageDescription,
						suggestedPartId: named?.id ?? null,
						suggestedPartNumber: named?.part_number || null,
						reasoning: full.slice(0, 2000),
						confidence: null
					}).catch(() => {});
				}
			}
		}
	});

	const headers: Record<string, string> = {
		'Content-Type': 'text/plain; charset=utf-8',
		'Cache-Control': 'no-store',
		'x-answer-source': nlp ? `llm+nlp:${nlp.intent}` : 'llm'
	};
	const exposed = ['x-answer-source'];
	if (suggestionId) {
		headers['x-suggestion-id'] = suggestionId;
		exposed.push('x-suggestion-id');
	}
	headers['Access-Control-Expose-Headers'] = exposed.join(', ');

	return new Response(rs, { headers });
};
import crypto from 'node:crypto';
import { env } from '$env/dynamic/private';
import { generateReply, buildWhatsAppSystemPrompt, type ChatMessage } from '$lib/server/assistant';
import { sendWhatsAppText, getSupabaseAdmin, downloadWhatsAppMedia } from '$lib/server/whatsapp';
import { getPartsCatalogContext } from '$lib/server/catalog';
import { getChatSettings } from '$lib/server/chat-settings';
import { INJECTION_ANSWER, checkImage, isInjectionAttempt, sanitizeHistory } from '$lib/server/chat-guard';
import { MAX_MESSAGE_CHARS, redactPersonalData } from '$lib/chat-safety';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
	const mode = url.searchParams.get('hub.mode');
	const token = url.searchParams.get('hub.verify_token');
	const challenge = url.searchParams.get('hub.challenge');
	if (mode === 'subscribe' && token === env.WHATSAPP_VERIFY_TOKEN) {
		return new Response(challenge, { status: 200 });
	}
	return new Response('Forbidden', { status: 403 });
};

function verifySignature(raw: string, signature: string | null): boolean {
	if (!signature) return false;
	const expected =
		'sha256=' +
		crypto.createHmac('sha256', env.WHATSAPP_APP_SECRET).update(raw).digest('hex');
	const a = Buffer.from(signature);
	const b = Buffer.from(expected);
	return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const POST: RequestHandler = async ({ request }) => {
	const raw = await request.text();
	if (!verifySignature(raw, request.headers.get('x-hub-signature-256'))) {
		return new Response('Invalid signature', { status: 401 });
	}

	const value = JSON.parse(raw)?.entry?.[0]?.changes?.[0]?.value;
	const message = value?.messages?.[0];

	if (!message) return new Response('ok', { status: 200 });

	const from = message.from as string;
	const wamId = message.id as string;
	const type = message.type as string;

	const textBody = type === 'text' ? redactPersonalData(String(message.text?.body ?? '').slice(0, MAX_MESSAGE_CHARS)).text : '';
	const imageCaption =
		type === 'image' ? redactPersonalData(String(message.image?.caption ?? '').slice(0, MAX_MESSAGE_CHARS)).text.trim() : '';

	let storedBody: string;
	if (type === 'text') storedBody = textBody;
	else if (type === 'image') storedBody = imageCaption ? `[image] ${imageCaption}` : '[image]';
	else storedBody = `[${type}]`;

	const supabase = getSupabaseAdmin();

	const { error: claimError } = await supabase
		.from('whatsapp_messages')
		.insert({ wa_id: from, wam_id: wamId, role: 'user', body: storedBody });
	if (claimError) return new Response('ok', { status: 200 });

	let currentContent: ChatMessage['content'];

	const reply = async (text: string) => {
		await sendWhatsAppText(from, text);
		await supabase.from('whatsapp_messages').insert({ wa_id: from, role: 'assistant', body: text });
		return new Response('ok', { status: 200 });
	};

	if (isInjectionAttempt(type === 'text' ? textBody : imageCaption)) {
		return reply(INJECTION_ANSWER);
	}

	if (type === 'text') {
		currentContent = textBody;
	} else if (type === 'image') {
		const media = await downloadWhatsAppMedia(message.image.id);
		if (!media) {
			const err =
				"I couldn't read that image. Please resend a clear, well-lit photo of the boiler part (JPG or PNG, under 5MB).";
			await sendWhatsAppText(from, err);
			await supabase
				.from('whatsapp_messages')
				.insert({ wa_id: from, role: 'assistant', body: err });
			return new Response('ok', { status: 200 });
		}
		const imageBlock = {
			type: 'image' as const,
			source: { type: 'base64' as const, media_type: media.mediaType, data: media.data }
		};
		const imageProblem = checkImage(imageBlock);
		if (imageProblem) return reply(imageProblem);
		const caption = imageCaption;
		currentContent = [
			imageBlock,
			{
				type: 'text',
				text:
					caption ||
					'Please identify this boiler part from the photo and suggest the correct spare part.'
			}
		];
	} else {
		const msg =
			'I can help with text questions and photos of boiler parts. Please send a clear photo or describe what you need.';
		await sendWhatsAppText(from, msg);
		await supabase.from('whatsapp_messages').insert({ wa_id: from, role: 'assistant', body: msg });
		return new Response('ok', { status: 200 });
	}

	const { data: rows } = await supabase
		.from('whatsapp_messages')
		.select('role, body')
		.eq('wa_id', from)
		.order('created_at', { ascending: false })
		.limit(20);

	const stored: ChatMessage[] = (rows ?? [])
		.reverse()
		.map((r) => ({ role: r.role as 'user' | 'assistant', content: r.body as string }));
	if (stored.length) stored[stored.length - 1].content = currentContent;
	else stored.push({ role: 'user', content: currentContent });
	const history = sanitizeHistory(stored).messages as ChatMessage[];
	if (!history.length) return new Response('ok', { status: 200 });

	const { contactEmail } = await getChatSettings();
	const system = buildWhatsAppSystemPrompt(contactEmail) + (await getPartsCatalogContext());
	const answer = await generateReply(history, system);

	return reply(answer);
};
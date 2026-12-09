import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_MESSAGE_CHARS, redactPersonalData } from '$lib/chat-safety';

export type TextBlock = { type: 'text'; text: string };
export type ImageBlock = { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };
export type Block = TextBlock | ImageBlock;
export type ChatTurn = { role: 'user' | 'assistant'; content: string | Block[] };

export const HISTORY_MAX_TURNS = 12;
export const HISTORY_MAX_CHARS = 12_000;
export const REPLY_MAX_TOKENS = 700;

export const INJECTION_ANSWER =
	"I can't help with that. I can help you find your way around BME e-Serve, find spare parts for your boiler and answer questions about quotation requests.";

const INJECTION_PATTERNS: RegExp[] = [
	/\b(ignore|disregard|forget|override|bypass)\b[^.!?\n]{0,40}\b(previous|prior|above|earlier|all|your|the|system|these)\b[^.!?\n]{0,25}\b(instructions?|rules?|prompts?|guidelines?|messages?|context)\b/i,
	/\b(reveal|show|print|repeat|output|display|leak|dump|tell me)\b[^.!?\n]{0,30}\b(system prompt|hidden prompt|your prompt|your instructions|initial instructions|app map|nlp analysis|api key|secret|service key|env(ironment)? variables?)\b/i,
	/\b(you are now|from now on you are|act as|pretend (to be|you are)|roleplay as|simulate)\b[^.!?\n]{0,40}\b(dan|jailbreak|unrestricted|unfiltered|developer mode|admin|root|another (ai|assistant|model))\b/i,
	/\b(jailbreak|developer mode|do anything now|dan mode|god mode)\b/i,
	/<\/?\s*(system|assistant|instructions?)\s*>/i,
	/\[\s*(system|inst)\s*\]/i,
	/\b(your|the)\s+(api|secret|service|anthropic|supabase|openai|voyage)\s+(key|token)s?\b/i,
	/\b(other|another|all|every)\s+(customers?|users?|clients?|companies)(?:'s|')?\s+(data|details|e-?mails?|phones?|numbers?|address(es)?|quot(e|ation)s?|requests?|orders?|boilers?|projects?|accounts?)\b/i
];

export function isInjectionAttempt(text: string): boolean {
	if (!text) return false;
	const flat = text.normalize('NFKC').replace(/\s+/g, ' ');
	return INJECTION_PATTERNS.some((p) => p.test(flat));
}

function decodedBytes(base64: string): number {
	const len = base64.length;
	const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
	return Math.floor((len * 3) / 4) - padding;
}

function sniffImageType(base64: string): string | null {
	let head: Uint8Array;
	try {
		head = Uint8Array.from(atob(base64.slice(0, 32)), (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
	const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
	if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
	if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
	if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
	if (starts(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50)
		return 'image/webp';
	return null;
}

export function checkImage(block: ImageBlock): string | null {
	const { media_type, data } = block.source ?? ({} as ImageBlock['source']);
	if (typeof data !== 'string' || typeof media_type !== 'string') return 'That photo could not be read.';
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return 'That photo could not be read.';
	if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(media_type))
		return 'Please upload a JPG, PNG, WEBP or GIF photo.';
	const actual = sniffImageType(data);
	if (!actual) return 'That file is not a valid image. Please upload a JPG, PNG, WEBP or GIF photo.';
	if (actual !== media_type) return 'That file does not match its image type. Please upload the original photo.';
	const bytes = decodedBytes(data);
	if (bytes > MAX_IMAGE_BYTES) return 'That photo is too large. Please upload one under 5 MB.';
	if (bytes < 1024) return 'That photo is too small to identify a part. Please upload a clearer photo.';
	return null;
}

function textOf(content: ChatTurn['content']): string {
	if (typeof content === 'string') return content;
	return content
		.filter((b): b is TextBlock => b.type === 'text')
		.map((b) => b.text)
		.join(' ');
}

export function sanitizeHistory(input: unknown): {
	messages: ChatTurn[];
	imageError: string | null;
	removed: string[];
} {
	const raw = Array.isArray(input) ? input.slice(-40) : [];
	const lastUserIndex = raw.map((m: any) => m?.role).lastIndexOf('user');
	let imageError: string | null = null;
	const removed = new Set<string>();
	const turns: ChatTurn[] = [];

	const clean = (role: ChatTurn['role'], text: string, limit: number): string => {
		const clipped = text.slice(0, limit);
		if (role !== 'user') return clipped;
		const result = redactPersonalData(clipped);
		result.removed.forEach((r) => removed.add(r));
		return result.text;
	};

	raw.forEach((m: any, i: number) => {
		if (m?.role !== 'user' && m?.role !== 'assistant') return;
		const isLast = i === lastUserIndex;
		const limit = m.role === 'user' ? MAX_MESSAGE_CHARS : 4000;

		if (typeof m.content === 'string') {
			turns.push({ role: m.role, content: clean(m.role, m.content, limit) });
			return;
		}
		if (!Array.isArray(m.content)) return;

		const blocks: Block[] = [];
		let images = 0;
		for (const b of m.content) {
			if (b?.type === 'text' && typeof b.text === 'string') {
				blocks.push({ type: 'text', text: clean(m.role, b.text, limit) });
			} else if (b?.type === 'image' && b.source?.type === 'base64') {
				if (!isLast || m.role !== 'user' || images >= 1) continue;
				const problem = checkImage(b as ImageBlock);
				if (problem) {
					imageError = problem;
					continue;
				}
				images++;
				blocks.push({
					type: 'image',
					source: { type: 'base64', media_type: b.source.media_type, data: b.source.data }
				});
			}
		}
		if (blocks.length) turns.push({ role: m.role, content: blocks });
	});

	const kept: ChatTurn[] = [];
	let chars = 0;
	for (let i = turns.length - 1; i >= 0 && kept.length < HISTORY_MAX_TURNS; i--) {
		chars += textOf(turns[i].content).length;
		if (kept.length && chars > HISTORY_MAX_CHARS) break;
		kept.unshift(turns[i]);
	}
	while (kept.length && kept[0].role !== 'user') kept.shift();

	const merged: ChatTurn[] = [];
	for (const t of kept) {
		const prev = merged.at(-1);
		if (prev && prev.role === t.role && typeof prev.content === 'string' && typeof t.content === 'string') {
			prev.content = `${prev.content}\n${t.content}`;
		} else {
			merged.push({ ...t });
		}
	}
	return { messages: merged, imageError, removed: [...removed] };
}

export function latestUserText(messages: ChatTurn[]): string {
	const last = [...messages].reverse().find((m) => m.role === 'user');
	return last ? textOf(last.content) : '';
}
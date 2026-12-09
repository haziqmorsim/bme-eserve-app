import { getSupabaseAdmin } from './whatsapp';

const CACHE_MS = 60 * 1000;
const DEFAULT_DAILY_LIMIT = 50;
export const BURST_LIMIT = 8;
export const BURST_WINDOW_SECONDS = 60;

export type ChatSettings = {
	contactEmail: string;
	dailyLimit: number;
};

let cache: { at: number; value: ChatSettings } | null = null;

export async function getChatSettings(): Promise<ChatSettings> {
	if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;

	const value: ChatSettings = { contactEmail: '', dailyLimit: DEFAULT_DAILY_LIMIT };
	try {
		const { data, error } = await getSupabaseAdmin()
			.from('app_settings')
			.select('key, value')
			.in('key', ['admin_email', 'chatbot_daily_limit']);
		if (error) throw error;

		for (const row of data ?? []) {
			if (row.key === 'admin_email') {
				const email = String(row.value ?? '').trim();
				if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) value.contactEmail = email;
			}
			if (row.key === 'chatbot_daily_limit') {
				const n = Number.parseInt(String(row.value ?? ''), 10);
				if (Number.isFinite(n) && n >= 0) value.dailyLimit = n;
			}
		}
		cache = { at: Date.now(), value };
	} catch (e) {
		console.error('chat settings: read failed, using defaults', e);
	}
	return value;
}

export type QuotaResult = { allowed: true } | { allowed: false; reason: 'daily' | 'burst'; message: string };

export async function consumeChatQuota(userId: string, settings: ChatSettings): Promise<QuotaResult> {
	try {
		const { data, error } = await getSupabaseAdmin().rpc('consume_chatbot_quota', {
			p_user: userId,
			p_daily_limit: settings.dailyLimit,
			p_burst_limit: BURST_LIMIT,
			p_window_seconds: BURST_WINDOW_SECONDS
		});
		if (error) throw error;

		const row = Array.isArray(data) ? data[0] : data;
		if (!row || row.allowed) return { allowed: true };

		if (row.reason === 'burst') {
			return {
				allowed: false,
				reason: 'burst',
				message: "You're sending messages very quickly. Please wait a minute and try again."
			};
		}
		const contact = settings.contactEmail
			? ` If you need help before then, please contact Boilermech at ${settings.contactEmail}.`
			: '';
		return {
			allowed: false,
			reason: 'daily',
			message: `You've reached today's limit of ${settings.dailyLimit} chatbot messages. Please try again tomorrow.${contact}`
		};
	} catch (e) {
		console.error('chat quota: check failed, allowing the message', e);
		return { allowed: true };
	}
}
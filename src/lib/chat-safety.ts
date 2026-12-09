export const MAX_MESSAGE_CHARS = 1000;

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type Rule = { label: string; pattern: RegExp; check?: (match: string) => boolean };

function luhnValid(value: string): boolean {
	const digits = value.replace(/\D/g, '');
	if (digits.length < 13 || digits.length > 19) return false;
	let sum = 0;
	let double = false;
	for (let i = digits.length - 1; i >= 0; i--) {
		let d = Number(digits[i]);
		if (double) {
			d *= 2;
			if (d > 9) d -= 9;
		}
		sum += d;
		double = !double;
	}
	return sum % 10 === 0;
}

const RULES: Rule[] = [
	{
		label: 'password',
		pattern:
			/\b(?:pass(?:word|wd)?|pwd|kata laluan|pin|otp)\b(?:\s*[:=]\s*\S{3,}|\s+is\s+(?=\S*[\d!@#$%^&*])\S{4,})/gi
	},
	{ label: 'e-mail address', pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi },
	{ label: 'card number', pattern: /\b(?:\d[ -]?){13,19}\b/g, check: luhnValid },
	{ label: 'IC number', pattern: /\b\d{6}-?\d{2}-?\d{4}\b/g },
	{ label: 'phone number', pattern: /(?:\+?6?0)[ -]?1\d[ -]?\d{3,4}[ -]?\d{4}\b|\+\d{1,3}[ -]?\d{2,4}[ -]?\d{3,4}[ -]?\d{3,4}\b/g },
	{ label: 'bank account number', pattern: /\b(?:account|acct|akaun)\s*(?:no\.?|number)?\s*[:#]?\s*\d{8,17}\b/gi }
];

export function redactPersonalData(text: string): { text: string; removed: string[] } {
	let out = text ?? '';
	const removed = new Set<string>();
	for (const rule of RULES) {
		out = out.replace(rule.pattern, (match) => {
			if (rule.check && !rule.check(match)) return match;
			removed.add(rule.label);
			return `[${rule.label} removed]`;
		});
	}
	return { text: out, removed: [...removed] };
}

export function redactionNotice(removed: string[]): string {
	if (!removed.length) return '';
	const list =
		removed.length === 1
			? removed[0]
			: `${removed.slice(0, -1).join(', ')} and ${removed[removed.length - 1]}`;
	return `For your privacy, your ${list} was removed before sending. Please don't share personal details in the chat.`;
}
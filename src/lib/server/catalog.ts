import { getSupabaseAdmin } from './whatsapp';
import { stripPartNumbers } from './retrieval';

let cache: { text: string; at: number } | null = null;
const TTL_MS = 5 * 60 * 1000;
const MAX_LINES = 150;

export async function getPartsCatalogContext(): Promise<string> {
    if (cache && Date.now() - cache.at < TTL_MS) return cache.text;

    try {
        const supabase = getSupabaseAdmin();
        const { data, error } = await supabase.from('parts').select('name, description').limit(1000);
        if (error || !data?.length) return '';

        const seen = new Set<string>();
        const lines: string[] = [];
        for (const p of data as Array<{ name: string | null; description: string | null }>) {
            const name = (p.name ?? '').trim();
            if (!name || seen.has(name.toLowerCase())) continue;
            seen.add(name.toLowerCase());
            const desc = stripPartNumbers(p.description);
            const text = desc && desc.toLowerCase() !== name.toLowerCase() ? `${name} - ${desc}` : name;
            lines.push(`- ${text}`.slice(0, 140));
            if (lines.length >= MAX_LINES) break;
        }
        if (!lines.length) return '';

        const text =
            '\n\nSpare parts catalogue (suggest ONLY from this list, by name; never show part numbers):\n' +
            lines.join('\n');
        cache = { text, at: Date.now() };
        return text;
    } catch (e) {
        console.error('Catalog content error:', e);
        return '';
    }
}
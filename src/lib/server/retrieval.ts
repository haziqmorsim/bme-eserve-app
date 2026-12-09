import { env } from "$env/dynamic/private";
import { getSupabaseAdmin } from "./whatsapp";

const VOYAGE_URL = 'https://api.voyageai.com/v1/embeddings';
const EMBED_MODEL = 'voyage-3';

export type RetrievedPart = {
    id: string;
    part_number: string;
    name: string;
    description: string | null;
    in_stock: boolean | null;
    similarity: number;
};

export async function embedQuery(text: string): Promise<number[] | null> {
    const key = env.VOYAGE_API_KEY;
    if (!key || !text.trim()) return null;

    try {
        const res = await fetch(VOYAGE_URL, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${key}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                input: [text.slice(0, 2000)],
                model: EMBED_MODEL,
                input_type: 'query'
            })
        });
        if (!res.ok) {
            console.error('Voyage embed failed:', res.status);
            return null;
        }
        const json = await res.json();
        return json?.data?.[0]?.embedding ?? null;
    } catch (e) {
        console.error('Voyage embed error:', e);
        return null;
    }
}

export async function retrieveParts(query: string, limit = 8): Promise<RetrievedPart[]> {
    const embedding = await embedQuery(query);
    if (!embedding) return [];

    try {
        const supabase = getSupabaseAdmin();
        const { data, error } = await supabase.rpc('match_parts', {
            query_embedding: embedding,
            match_count: limit,
            min_similarity: 0.25
        });
        if (error) {
            console.error('match_parts error:', error.message);
            return [];
        }
        return (data ?? []) as RetrievedPart[];
    } catch (e) {
        console.error('retrieveParts error:', e);
        return [];
    }
}

const PART_NUMBER_LIKE = /\b(?=[a-z0-9-]*\d[a-z0-9-]*\d[a-z0-9-]*\d)(?=[a-z0-9-]*[a-z])[a-z0-9-]{6,}\b/gi;

export function stripPartNumbers(text: string | null | undefined): string {
    return (text ?? '').replace(PART_NUMBER_LIKE, '').replace(/\s{2,}/g, ' ').replace(/^[\s\-,;:()]+|[\s\-,;:()]+$/g, '');
}

export function formatCandidates(parts: RetrievedPart[], opts: { partNumbers?: boolean } = {}): string {
    if (!parts.length) return '';
    const withNumbers = opts.partNumbers ?? true;
    const lines = parts.map((p) => {
        if (withNumbers) {
            const desc = p.description ? ` - ${p.description}` : '';
            return `- ${p.part_number} | ${p.name}${desc}`.slice(0, 220);
        }
        const desc = stripPartNumbers(p.description);
        return `- ${p.name}${desc && desc.toLowerCase() !== p.name.toLowerCase() ? ` - ${desc}` : ''}`.slice(0, 220);
    });
    const rule = withNumbers
        ? 'suggest ONLY from the list'
        : 'suggest ONLY from the list, by name; never show part numbers';
    return (
        '\n\nMost relevant catalogue parts for this question ' +
        `(ranked by semantic similarity; ${rule}):\n` +
        lines.join('\n')
    );
}
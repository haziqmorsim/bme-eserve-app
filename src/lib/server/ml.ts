import { env } from "$env/dynamic/private";

const TIMEOUT_MS = 6000;
const MAX_TEXTS = 200;

export type PartGuess = {
    class_key: string;
    part_number: string | null;
    name: string;
    probability: number;
};

export type PredictResult = {
    model: { run_id: string; version: string | null; trained_at: string | null; accuracy: number | null };
    predictions: PartGuess[][];
};

export function mlConfigured(): boolean {
    return !!env.ML_SERVICE_URL;
}

export async function predictParts(texts:string[], topK = 3): Promise<PredictResult | null> {
    const base = env.ML_SERVICE_URL;
    if (!base || texts.length === 0) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
        const res = await fetch(`${base.replace(/\/+$/, '')}/predict/part`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(env.ML_SERVICE_KEY ? { 'x-eserve-key': env.ML_SERVICE_KEY } : {})
            },
            body: JSON.stringify({
                texts: texts.slice(0, MAX_TEXTS).map((t) => (t ?? '').slice(0, 4000)),
                top_k: topK
            }),
            signal: controller.signal
        });

        if (!res.ok) {
            console.warn('ml: predict returned', res.status);
            return null;
        }

        const json = await res.json();
        if (!json?.model || !Array.isArray(json.predictions)) return null;
        return json as PredictResult;
    } catch (e) {
        const err = e as Error & { cause?: { code?: string; message?: string } };
        console.warn(
            'ml: predict failed',
            err?.name,
            err?.message,
            err?.cause?.code ?? err?.cause?.message ?? ''
        );
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export function partClassKey(partNumber: string | null | undefined, name: string | null | undefined): string {
    const pn = (partNumber ?? '').trim();
    if (!pn || pn === '-') return 'name:' + (name ?? '').trim().toLowerCase();
    return pn.toUpperCase();
}
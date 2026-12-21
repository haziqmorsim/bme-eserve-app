import { MYT_OFFSET_MS } from "./sla";

export type RangeKey = '30d' | '90d' | '12m' | 'all';

export const RANGE_OPTIONS: Array<{ key: RangeKey; label: string; days: number | null }> = [
    { key: '30d', label: 'Last 30 days', days: 30 },
    { key: '90d', label: 'Last 90 days', days: 90 },
    { key: '12m', label: 'Last 12 months', days: 365 },
    { key: 'all', label: 'All time', days: null }
];

export const DEFAULT_RANGE: RangeKey = '90d';

export function parseRange(v: string | null | undefined): RangeKey {
    return RANGE_OPTIONS.some((r) => r.key === v) ? (v as RangeKey) : DEFAULT_RANGE;
}

export type Summary = {
    n: number;
    medianMs: number | null;
    avgMs: number | null;
    withinN: number;
    withinPct: number | null;
};

export const EMPTY_SUMMARY: Summary = { n: 0, medianMs: null, avgMs: null, withinN: 0, withinPct: null };

export function median(values: number[]): number | null {
    if (values.length === 0) return null;
    const s = [...values].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function summarize(durationsMs: number[], targetMs: number): Summary {
    const n = durationsMs.length;
    if (n === 0) return { ...EMPTY_SUMMARY };
    const sum = durationsMs.reduce((a, b) => a + b, 0);
    const withinN = durationsMs.filter((d) => d <= targetMs).length;
    return {
        n,
        medianMs: median(durationsMs),
        avgMs: Math.round(sum / n),
        withinN,
        withinPct: Math.round((withinN / n) * 100)
    };
}

export type Bucket = { label: string; count: number };

const hLabel = (h: number) => (Number.isInteger(h) ? `${h}h` : `${Math.round(h * 10) / 10}h`);

export function bucketize(durationsMs: number[], boundsHours: number[]): Bucket[] {
    const bounds = [...new Set(boundsHours.filter((h) => h > 0))].sort((a, b) => a - b);
    const labels = [`Under ${hLabel(bounds[0])}`];
    for (let i = 1; i < bounds.length; i++) labels.push(`${hLabel(bounds[i - 1])}\u2013${hLabel(bounds[i])}`);
    labels.push(`Over ${hLabel(bounds[bounds.length - 1])}`);

    const counts = labels.map(() => 0);
    for (const ms of durationsMs) {
        const h = ms / 3_600_000;
        let i = bounds.findIndex((b) => h < b);
        if (i === -1) i = bounds.length;
        counts[i]++;
    }
    return labels.map((label, i) => ({ label, count: counts[i] }));
}

export function weekStartMs(ms: number): number {
    const shifted = new Date(ms + MYT_OFFSET_MS);
    const sinceMonday = (shifted.getUTCDay() + 6) % 7;
    shifted.setUTCHours(0, 0, 0, 0);
    shifted.setUTCDate(shifted.getUTCDate() - sinceMonday);
    return shifted.getTime() - MYT_OFFSET_MS;
}

export function fmtDur(ms: number | null | undefined): string {
    if (ms == null) return '\u2014';
    const mins = Math.round(ms / 60_000);
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return rh ? `${d}d ${rh}h` : `${d}d`;
}
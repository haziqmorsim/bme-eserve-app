import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { STAFF_ROLES as STAFF } from "$lib/roles";
import { DEFAULT_SLA, MYT_OFFSET_MS, slaStateWeekday, weekdayMsBetween } from "$lib/sla";
import { toMap, num } from "$lib/settings";
import { RANGE_OPTIONS, bucketize, median, parseRange, summarize, weekStartMs, type Summary } from "$lib/response-stats";

const PAGE = 1000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const TREND_WEEKS = 13;
const DEFAULT_ENQUIRY_TARGET_HOURS = 48;

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
        const { data, error: err } = await build(from, from + PAGE - 1);
        if (err) throw error(500, err.message);
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE) break;
    }
    return rows;
}

async function fetchIn<T>(ids: string[], build: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
    const rows: T[] = [];
    for (let i = 0; i < ids.length; i += 150) {
        const { data, error: err } = await build(ids.slice(i, i + 150));
        if (err) throw error(500, err.message);
        rows.push(...(data ?? []));
    }
    return rows;
}

type PersonRow = {
    id: string | null;
    name: string;
    requests: Summary;
    enquiries: Summary;
    openRequests: number;
    openEnquiries: number;
    overdueNow: number;
};

export const load: PageServerLoad = async ({ parent, url, locals: { supabase } }) => {
    const { profile } = await parent();
    if (!profile || !STAFF.has(profile.role)) throw error(403, 'Forbidden');

    const range = parseRange(url.searchParams.get('range'));
    const days = RANGE_OPTIONS.find((r) => r.key === range)!.days;
    const now = Date.now();

    const thisWeek = weekStartMs(now);
    const trendStart = thisWeek - (TREND_WEEKS - 1) * 7 * DAY_MS;
    const rangeStart = days == null ? null : now - days * DAY_MS;
    const fetchFrom = rangeStart == null ? null : Math.min(rangeStart, trendStart);
    const fetchFromISO = fetchFrom == null ? null : new Date(fetchFrom).toISOString();

    const { data: settingRows } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['sla_warn_hours', 'sla_overdue_hours', 'enquiry_reminder_hours']);
    const settings = toMap(settingRows);
    const sla = {
        warnHours: num(settings, 'sla_warn_hours', DEFAULT_SLA.warnHours),
        overdueHours: num(settings, 'sla_overdue_hours', DEFAULT_SLA.overdueHours),
    };
    const enquiryTargetHours = Math.max(1, num(settings, 'enquiry_reminder_hours', DEFAULT_ENQUIRY_TARGET_HOURS));
    const requestTargetMs = sla.warnHours * HOUR_MS;
    const enquiryTargetMs = enquiryTargetHours * HOUR_MS;

    const [closedQuotes, openQuotes, repliedEnquiries, openEnquiries, closeApprovals] = await Promise.all([
        fetchAll<any>((from, to) => {
            let q = supabase
                .from('quotes')
                .select('id, created_at, reviewed_at')
                .eq('status', 'closed')
                .not('reviewed_at', 'is', null)
                .order('reviewed_at', { ascending: false })
                .range(from, to);
            if (fetchFromISO) q = q.gte('reviewed_at', fetchFromISO);
            return q;
        }),
        fetchAll<any>((from, to) => supabase
            .from('quotes')
            .select('id, created_at, assigned_to')
            .eq('status', 'open')
            .order('created_at')
            .range(from, to)
        ),
        fetchAll<any>((from, to) => {
            let q = supabase
                .from('enquiries')
                .select('id, created_at, replied_at, replied_by')
                .not('replied_at', 'is', null)
                .order('replied_at', { ascending: false })
                .range(from, to);
            if (fetchFromISO) q = q.gte('replied_at', fetchFromISO);
            return q;
        }),
        fetchAll<any>((from, to) => supabase
        .from('enquiries')
        .select('id, created_at, assigned_to')
        .is('replied_at', null)
        .order('created_at')
        .range(from, to)
        ),
        fetchAll<any>((from, to) => {
            let q = supabase
                .from('quote_approvals')
                .select('quote_id, reviewer_id, created_at')
                .eq('action', 'closed')
                .order('created_at', { ascending: true })
                .range(from, to);
            if (fetchFrom != null) q = q.gte('created_at', new Date(fetchFrom - HOUR_MS).toISOString());
            return q;
        })
    ]);
    
    const closerByQuote = new Map<string, string | null>();
    for (const a of closeApprovals) {
        if (!closerByQuote.has(a.quote_id)) closerByQuote.set(a.quote_id, a.reviewer_id ?? null);
    }

    const latestAction = new Map<string, string>();
    const openIds = openQuotes.map((q: any) => q.id);
    const openApprovals = await fetchIn<any>(openIds, (chunk) =>
        supabase.from('quote_approvals').select('quote_id, created_at').in('quote_id', chunk)
    );
    for (const a of openApprovals) {
        const cur = latestAction.get(a.quote_id);
        if (!cur || a.created_at > cur) latestAction.set(a.quote_id, a.created_at);
    }

    const wanted = new Set<string>();
    for (const id of closerByQuote.values()) if (id) wanted.add(id);
    for (const e of repliedEnquiries) if (e.replied_by) wanted.add(e.replied_by);
    for (const q of openQuotes) if (q.assigned_to) wanted.add(q.assigned_to);
    for (const e of openEnquiries) if (e.assigned_to) wanted.add(e.assigned_to);

    const { data: staffRows } = await supabase.from('profiles').select('id, full_name, role').eq('role', 'staff');
    const names = new Map<string, string>();
    const staffIds = new Set<string>();
    for (const p of (staffRows ?? []) as any[]) {
        names.set(p.id, p.full_name || 'Unnamed staff');
        staffIds.add(p.id);
    }
    const missing = [...wanted].filter((id) => !names.has(id));
    const extra = await fetchIn<any>(missing, (chunk) => supabase.from('profiles').select('id, full_name').in('id', chunk));
    for (const p of extra) names.set(p.id, p.full_name || 'Unnamed');

    type Done = { who: string | null; ms: number; at: number };
    const requestsDone: Done[] = [];
    for (const q of closedQuotes) {
        const ms = weekdayMsBetween(new Date(q.created_at).getTime(), new Date(q.reviewed_at).getTime());
        requestsDone.push({ who: closerByQuote.get(q.id) ?? null, ms, at: new Date(q.reviewed_at).getTime() });
    }
    const enquiriesDone: Done[] = [];
    for (const e of repliedEnquiries) {
        const ms = weekdayMsBetween(new Date(e.created_at).getTime(), new Date(e.replied_at).getTime());
        enquiriesDone.push({ who: e.replied_by ?? null, ms, at: new Date(e.replied_at).getTime() });
    }

    const reqRange = requestsDone.filter((d) => rangeStart == null || d.at >= rangeStart);
    const enqRange = enquiriesDone.filter((d) => rangeStart == null || d.at >= rangeStart);

    const requests = summarize(reqRange.map((d) => d.ms), requestTargetMs);
    const enquiries = summarize(enqRange.map((d) => d.ms), enquiryTargetMs);

    const requestBuckets = bucketize(reqRange.map((d) => d.ms), [4, sla.warnHours, sla.overdueHours]);
    const enquiryBuckets = bucketize(enqRange.map((d) => d.ms), [4, enquiryTargetHours, enquiryTargetHours * 2]);

    const weekStarts = Array.from({ length: TREND_WEEKS }, (_, i) => trendStart + i * 7 * DAY_MS);
    const weekIndex = (at: number) => Math.round((weekStartMs(at) - trendStart) / (7 * DAY_MS));
    const reqWeeks: number[][] = weekStarts.map(() => []);
    const enqWeeks: number[][] = weekStarts.map(() => []);
    for (const d of requestsDone) {
        const i = weekIndex(d.at);
        if (i >= 0 && i < TREND_WEEKS) reqWeeks[i].push(d.ms);
    }
    for (const d of enquiriesDone) {
        const i = weekIndex(d.at);
        if (i >= 0 && i < TREND_WEEKS) enqWeeks[i].push(d.ms);
    }
    const toHours = (ms: number | null) => (ms == null ? 0 : Math.round((ms / HOUR_MS) * 10) / 10);
    const trend = weekStarts.map((start, i) => {
        const d = new Date(start + MYT_OFFSET_MS);
        const label = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
        return { label, values: [toHours(median(reqWeeks[i])), toHours(median(enqWeeks[i]))] };
    });
    const trendHasData = trend.some((t) => t.values.some((v) => v > 0));

    const people = new Map<string | null, PersonRow>();
    const person = (id: string | null): PersonRow => {
        let p = people.get(id);
        if (!p) {
            p = {
                id,
                name: id ? (names.get(id) ?? 'Former staff') : 'Unassigned',
                requests: summarize([], 0),
                enquiries: summarize([], 0),
                openRequests: 0,
                openEnquiries: 0,
                overdueNow: 0
            };
            people.set(id, p);
        }
        return p;
    };

    for (const id of staffIds) person(id);

    const byWho = (rows: Done[], target: number) => {
        const groups = new Map<string, number[]>();
        for (const d of rows) {
            if (!d.who) continue;
            const list = groups.get(d.who) ?? [];
            list.push(d.ms);
            groups.set(d.who, list);
        }
        return [...groups].map(([id, list]) => [id, summarize(list, target)] as const);
    };
    for (const [id, s] of byWho(reqRange, requestTargetMs)) person(id).requests = s;
    for (const [id, s] of byWho(enqRange, enquiryTargetMs)) person(id).enquiries = s;

    for (const q of openQuotes) {
        const p = person(q.assigned_to ?? null);
        p.openRequests++;
        if (slaStateWeekday(latestAction.get(q.id) ?? q.created_at, now, sla) === 'overdue') p.overdueNow++;
    }
    for (const e of openEnquiries) {
        const p = person(e.assigned_to ?? null);
        p.openEnquiries++;
        if (weekdayMsBetween(new Date(e.created_at).getTime(), now) >= enquiryTargetMs) p.overdueNow++;
    }

    const unassigned = people.get(null) ?? null;
    const team = [...people.values()]
        .filter((p) => p.id !== null)
        .sort(
            (a, b) =>
                b.requests.n + b.enquiries.n - (a.requests.n + a.enquiries.n) ||
                a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
        );

    return {
        title: 'Response Times',
        range,
        meId: profile.id as string,
        requests,
        enquiries,
        requestBuckets,
        enquiryBuckets,
        requestTargetHours: sla.warnHours,
        requestOverdueHours: sla.overdueHours,
        enquiryTargetHours,
        trend,
        trendHasData,
        team,
        unassigned,
        unattributedRequests: reqRange.filter((d) => !d.who).length,
        unattributedEnquiries: enqRange.filter((d) => !d.who).length,
        openRequests: openQuotes.length,
        openEnquiries: openEnquiries.length
    };
};
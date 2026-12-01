import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

import { STAFF_ROLES as STAFF } from '$lib/roles';

const PAGE = 1000;
const MAX_ROWS = 20000;

const COLUMNS = [
    'source',
    'source_id',
    'query_text',
    'class_key',
    'label_part_number',
    'label_part_name',
    'suggested_class_key',
    'boiler_code',
    'has_image',
    'model_confidence',
    'labelled_at'
] as const;

function cell(value: unknown): string {
    if (value === null || value === undefined) return '';
    const s = String(value);
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\r\n]/.test(safe) || safe !== s ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const GET: RequestHandler = async ({ locals: { supabase, safeGetSession } }) => {
    const { session } = await safeGetSession();
    if (!session?.user?.id) throw error(401, 'Unauthorized');

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .single();
    if (!profile || !STAFF.has(profile.role)) throw error(403, 'Forbidden');

    const rows: any[] = [];
    for (let from = 0; from < MAX_ROWS; from += PAGE) {
        const { data, error: err } = await supabase
            .from('training_text_labels')
            .select(COLUMNS.join(', '))
            .order('labelled_at', { ascending: true })
            .range(from, from + PAGE - 1);
        if (err) throw error(500, err.message);
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE) break;
    }

    const lines = [COLUMNS.join(',')];
    for (const r of rows) lines.push(COLUMNS.map((c) => cell(r[c])).join(','));

    const stamp = new Date().toISOString().slice(0, 10);
    return new Response('﻿' + lines.join('\r\n') + '\r\n', {
        headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="training-labels-${stamp}.csv"`,
            'Cache-Control': 'no-store'
        }
    });
};
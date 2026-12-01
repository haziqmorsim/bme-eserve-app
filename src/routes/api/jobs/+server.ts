import { enqueueJob, JOB_TYPES, type JobType } from "$lib/server/jobs";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

import { STAFF_ROLES as STAFF } from '$lib/roles';

async function staffRole(locals: App.Locals): Promise<{ userId: string; role: string } | null> {
    const { session } = await locals.safeGetSession();
    if (!session?.user?.id) return null;

    const { data: profile } = await locals.supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .single();

    if (!profile || !STAFF.has(profile.role)) return null;
    return { userId: session.user.id, role: profile.role };
}

export const POST: RequestHandler = async ({ request, locals }) => {
    const { session } = await locals.safeGetSession();
    if (!session?.user?.id) return json({ error: 'Unauthorized' }, { status: 401 });

    const staff = await staffRole(locals);
    if (!staff) return json({ error: 'Forbidden' }, { status: 403 });
    if (staff.role === 'developer') return json({ error: 'Read-only role' }, { status: 403 });

    let body: { type?: string; payload?: unknown };
    try {
        body = await request.json();
    } catch {
        return json({ error: 'Bad request' }, { status: 400 });
    }

    if (!JOB_TYPES.includes(body.type as JobType)) {
        return json({ error: 'Unknown job type' }, { status: 400 });
    }

    const result = await enqueueJob(
        body.type as JobType,
        (body.payload ?? {}) as any,
        staff.userId
    );

    if ('error' in result) return json(result, { status: 400 });
    return json({ ok: true, jobId: result.id, existing: result.existing ?? false });
};

export const GET: RequestHandler = async ({ url, locals }) => {
    const { session } = await locals.safeGetSession();
    if (!session?.user?.id) return json({ error: 'Unauthorized' }, { status: 401 });

    const staff = await staffRole(locals);
    if (!staff) return json({ error: 'Forbidden' }, { status: 403 });

    let query = locals.supabase
        .from('jobs')
        .select('id, job_type, status, attempts, max_attempts, result, error, created_at, finished_at')
        .order('created_at', { ascending: false })
        .limit(50);

    const id = url.searchParams.get('id');
    if (id) query = query.eq('id', id);

    const { data, error } = await query;

    if (error) return json({ error: error.message }, { status: 400 });
    return json({ jobs: data ?? [] });
};
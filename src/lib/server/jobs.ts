import { getSupabaseAdmin } from "./whatsapp";

export type JobType =
    | 'embed_parts'
    | 'bulk_tag_enquiries'
    | 'run_forecasts'
    | 'run_replacements'
    | 'train_part_classifier';

export const JOB_TYPES: JobType[] = [
    'embed_parts',
    'bulk_tag_enquiries',
    'run_forecasts',
    'run_replacements',
    'train_part_classifier'
];

export const ML_JOB_TYPES: ReadonlySet<JobType> = new Set([
    'run_forecasts',
    'run_replacements',
    'train_part_classifier'
]);

export type EnqueueResult = { id: string; existing?: boolean } | { error: string };

type MlPayload = { triggered_by?: string };

type Payloads = {
    embed_parts: { all?: boolean; part_ids?: string[] };
    bulk_tag_enquiries: {
        enquiry_ids: string[];
        part_id?: string | null;
        resolution?: 'part_identified' | 'no_part_needed' | 'not_applicable';
        resolved_by?: string | null;
    };
    run_forecasts: MlPayload;
    run_replacements: MlPayload;
    train_part_classifier: MlPayload;
};

const MAX_IDS = 500;
const RESOLUTIONS = ['part_identified', 'no_part_needed', 'not_applicable'];

function validate(type: JobType, payload: any): string | null {
    if (type === 'embed_parts') {
        if (payload?.part_ids && !Array.isArray(payload.part_ids)) return 'part_ids must be an array';
        if (payload?.part_ids?.length > MAX_IDS) return `part_ids exceeds ${MAX_IDS}`;
        return null;
    }

    if (type === 'bulk_tag_enquiries') {
        const ids = payload?.enquiry_ids;
        if (!Array.isArray(ids) || ids.length === 0) return 'enquiry_ids is required';
        if (ids.length > MAX_IDS) return `enquiry_ids exceeds ${MAX_IDS}`;
        if (!ids.every((i: unknown) => typeof i === 'string' && i.length > 0)) return 'enquiry_ids must be strings';

        const resolution = payload?.resolution ?? 'part_identified';
        if (!RESOLUTIONS.includes(resolution)) return 'invalid resolution';
        if (resolution === 'part_identified' && !payload?.part_id) return 'part_id is required when resolution is part_identified';
        return null;
    }

    if (ML_JOB_TYPES.has(type)) return null;

    return 'unknown job type';
}

export async function enqueueJob<T extends JobType>(
    type: T,
    payload: Payloads[T],
    requestedBy: string | null
): Promise<EnqueueResult> {
    const problem = validate(type, payload);
    if (problem) return { error: problem };

    try {
        const supabase = getSupabaseAdmin();

        const singleton = ML_JOB_TYPES.has(type) || (type === 'embed_parts' && !(payload as any)?.part_ids);
        if (singleton) {
            const { data: existing } = await supabase
                .from('jobs')
                .select('id')
                .eq('job_type', type)
                .in('status', ['queued', 'running'])
                .limit(1);
            if (existing?.length) return { id: existing[0].id, existing: true };
        }

        const body = ML_JOB_TYPES.has(type) ? { ...(payload ?? {}), triggered_by: 'staff' } : payload;

        const { data, error } = await supabase
            .from('jobs')
            .insert({ job_type: type, payload: body, requested_by: requestedBy })
            .select('id')
            .single();

        if (error) return { error: error.message };
        return { id: data.id };
    } catch (e) {
        console.error('enqueueJob failed:', e);
        return { error: 'Could not enqueue job' };
    }
}
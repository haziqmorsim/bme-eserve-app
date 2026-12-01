export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export type JobRow = {
    id: string;
    job_type: string;
    status: JobStatus;
    result: any;
    error: string | null;
};

type RunOptions = {
    pollMs?: number;
    timeoutMs?: number;
    onQueued?: (jobId: string, existing: boolean) => void;
};

export async function queueJob(type: string, payload: Record<string, unknown> = {}) {
    const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, payload })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body?.jobId) {
        throw new Error(body?.error ?? `Could not queue the job (${res.status}).`);
    }
    return { jobId: body.jobId as string, existing: !!body.existing };
}

export async function fetchJob(jobId: string): Promise<JobRow | null> {
    const res = await fetch(`/api/jobs?id=${encodeURIComponent(jobId)}`);
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    return body?.jobs?.[0] ?? null;
}

export async function runJob(type: string, options: RunOptions = {}): Promise<JobRow | null> {
    const { pollMs = 4000, timeoutMs = 4 * 60_000, onQueued } = options;
    const { jobId, existing } = await queueJob(type);
    onQueued?.(jobId, existing);

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, pollMs));
        const job = await fetchJob(jobId);
        if (job && ['succeeded', 'failed', 'cancelled'].includes(job.status)) return job;
    }
    return null;
}
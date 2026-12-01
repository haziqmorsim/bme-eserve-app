import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

import { STAFF_ROLES as STAFF } from '$lib/roles';

type Ref = { id: string; label: string; sub?: string };
type PartRef = Ref & { boiler_id: string | null };

export const load: PageServerLoad = async ({ parent, locals: { supabase } }) => {
    const { profile } = await parent();
    if (!profile || !STAFF.has(profile.role)) throw error(403, 'Forbidden');

    const [recordRes, projectRes, boilerRes, partRes, componentRes, linkRes, lifeRes] = await Promise.all([
        supabase
            .from('service_records')
            .select('id, project_id, boiler_id, part_id, serviced_on, action, quantity, failure_reason, premature, notes, created_at')
            .order('serviced_on', { ascending: false })
            .limit(300),
        supabase
            .from('projects')
            .select('id, project_no, name')
            .order('project_no'),
        supabase
            .from('boilers')
            .select('id, code, name')
            .order('code'),
        supabase
            .from('parts')
            .select('id, part_number, name, component_id')
            .order('part_number'),
        supabase
            .from('components')
            .select('id, boiler_id'),
        supabase
            .from('boiler_projects')
            .select('boiler_id, project_id'),
        supabase
            .from('part_service_life')
            .select('class_key, part_number, name, records, premature_records, projects, last_serviced_on, top_failure_reason, intervals, p25_days, median_days, p75_days')
            .order('intervals', { ascending: false })
            .order('records', { ascending: false })
            .limit(50)
    ]);

    const componentBoiler = new Map<string, string | null>(
        (componentRes.data ?? []).map((c: any) => [c.id, c.boiler_id ?? null])
    );

    const projects: Ref[] = (projectRes.data ?? []).map((p: any) => ({
        id: p.id,
        label: p.project_no,
        sub: p.name
    }));
    const boilers: Ref[] = (boilerRes.data ?? []).map((b: any) => ({
        id: b.id,
        label: b.code,
        sub: b.name
    }));
    const parts: PartRef[] = (partRes.data ?? []).map((p: any) => ({
        id: p.id,
        label: p.part_number,
        sub: p.name,
        boiler_id: componentBoiler.get(p.component_id) ?? null
    }));

    // project_id -> boiler ids assigned to it. Each project normally has one,
    // so the form can fill the boiler in for staff.
    const projectBoilers: Record<string, string[]> = {};
    for (const l of linkRes.data ?? []) {
        (projectBoilers[l.project_id] ??= []).push(l.boiler_id);
    }

    const byId = <T extends Ref>(list: T[]) => new Map(list.map((r) => [r.id, r]));
    const projectById = byId(projects);
    const boilerById = byId(boilers);
    const partById = byId(parts);

    const records = (recordRes.data ?? []).map((r: any) => ({
        ...r,
        project_label: projectById.get(r.project_id)?.label ?? '—',
        boiler_label: boilerById.get(r.boiler_id)?.label ?? '—',
        part_label: partById.get(r.part_id)?.label ?? '—',
        part_name: partById.get(r.part_id)?.sub ?? ''
    }));

    const life = (lifeRes.data ?? []).map((l: any) => ({
        ...l,
        records: Number(l.records ?? 0),
        intervals: Number(l.intervals ?? 0),
        premature_records: Number(l.premature_records ?? 0),
        median_days: l.median_days === null ? null : Number(l.median_days),
        p25_days: l.p25_days === null ? null : Number(l.p25_days),
        p75_days: l.p75_days === null ? null : Number(l.p75_days)
    }));

    return {
        records,
        projects,
        boilers,
        parts,
        projectBoilers,
        life,
        title: 'Service Records'
    };
};
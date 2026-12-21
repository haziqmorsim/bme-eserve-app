import { error, fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

import { STAFF_ROLES as STAFF, canAccessPage, isCustomerRole } from '$lib/roles';
import { requirePage } from '$lib/page-access';

type PartRef = { id: string; part_number: string; name: string };

const SUBJECT_MAX = 150;
const MESSAGE_MAX = 5000;

export const load: PageServerLoad = async ({ parent, locals: { supabase } }) => {
    const { profile } = await parent();
    requirePage(profile, 'enquiries');
    if (!profile) throw error(403, 'Forbidden');

    if (isCustomerRole(profile.role)) {
        const { data } = await supabase
            .from('enquiries')
            .select('id, subject, message, created_at, replied_at')
            .eq('user_id', profile.id)
            .order('created_at', { ascending: false });

        const noParts: PartRef[] = [];
        const noAssignees: { id: string; name: string }[] = [];
        return { view: 'customer' as const, enquiries: data ?? [], parts: noParts, assignees: noAssignees, title: "Enquiries" };
    }

    if (!STAFF.has(profile.role)) throw error(403, 'Forbidden');

    const [enquiryRes, partsRes, staffRes] = await Promise.all([
        supabase
            .from('enquiries')
            .select('id, name, email, company, subject, message, source, created_at, replied_at, replied_by, assigned_to, assigned_at, resolution, resolved_part_id, resolved_at')
            .order('created_at', { ascending: false }),
        supabase
            .from('parts')
            .select('id, part_number, name')
            .order('part_number', { ascending: true }),
        supabase.from('profiles').select('id, full_name, role, pages').eq('role', 'staff')
    ]);

    const staffName = (p: any): string => (p.full_name ?? '').trim() || 'Staff';
    const everyStaff = staffRes.data ?? [];
    const staffNames = new Map<string, string>(everyStaff.map((p: any) => [p.id, staffName(p)]));
    const assignees = everyStaff
        .filter((p: any) => canAccessPage(p, 'enquiries'))
        .map((p: any) => ({ id: p.id as string, name: staffName(p) }))
        .sort((a, b) => a.name.localeCompare(b.name));

    const parts: PartRef[] = partsRes.data ?? [];
    const partById = new Map<string, PartRef>(parts.map((p) => [p.id, p]));

    const rows = enquiryRes.data ?? [];

    const replierIds = [...new Set(rows.map((e: any) => e.replied_by).filter(Boolean))];
    const replierNames: Record<string, string | null> = {};
    if (replierIds.length) {
        const { data: repliers } = await supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', replierIds);
        for (const r of repliers ?? []) replierNames[r.id] = r.full_name;
    }

    const enquiries = rows.map((e: any) => {
        const part = e.resolved_part_id ? partById.get(e.resolved_part_id) : null;
        return {
            ...e,
            resolved_part_number: part?.part_number ?? null,
            resolved_part_name: part?.name ?? null,
            replied_by_name: (e.replied_by ? replierNames[e.replied_by] : null) ?? null,
            assigned_to_name: e.assigned_to ? (staffNames.get(e.assigned_to) ?? null) : null
        };
    });

    return { view: 'staff' as const, enquiries, parts, assignees, title: "Enquiries" };
};

export const actions: Actions = {
    create: async ({ request, locals: { supabase, safeGetSession } }) => {
        const { user } = await safeGetSession();
        if (!user) return fail(401, { error: 'Your session has expired. Please sign in again.' });

        const { data: profile } = await supabase
            .from('profiles')
            .select('id, full_name, email, company, role, pages')
            .eq('id', user.id)
            .maybeSingle();

        if (!profile || !isCustomerRole(profile.role) || !canAccessPage(profile, 'enquiries')) {
            return fail(403, { error: 'You cannot submit enquiries from this account.' });
        }

        const form = await request.formData();
        const subject = String(form.get('subject') ?? '').trim();
        const message = String(form.get('message') ?? '').trim();

        if (!subject) return fail(400, { field: 'subject', error: 'Enter a subject.' });
        if (subject.length > SUBJECT_MAX) {
            return fail(400, { field: 'subject', error: `The subject can be up to ${SUBJECT_MAX} characters.` });
        }
        if (!message) return fail(400, { field: 'message', error: 'Enter your message.' });
        if (message.length > MESSAGE_MAX) {
            return fail(400, { field: 'message', error: `The message can be up to ${MESSAGE_MAX} characters.` });
        }

        const { error: insertErr } = await supabase.from('enquiries').insert({
            user_id: user.id,
            source: 'customer',
            name: profile.full_name || profile.email || user.email || 'Customer',
            email: profile.email || user.email,
            company: profile.company ?? '',
            subject,
            message
        });

        if (insertErr) {
            console.error('Could not save customer enquiry:', insertErr.message);
            return fail(500, { error: 'Sorry, your enquiry could not be sent. Please try again.' });
        }

        return { success: true };
    }
};
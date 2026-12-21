import { goto, invalidateAll } from '$app/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isStaffRole } from '$lib/roles';

export type NotificationLike = {
    id: string;
    type: string;
    is_read?: boolean;
    quote_id?: string | null;
    data?: Record<string, any> | null;
};

function focusUrl(path: string, id: string | null | undefined): string {
    return id ? `${path}?focus=${encodeURIComponent(id)}` : path;
}

export function notificationHref(n: NotificationLike, role: string | null | undefined): string {
    const staff = isStaffRole(role);
    const d = n.data ?? {};

    switch (n.type) {
        case 'submitted':
        case 'forwarded':
        case 'reopened':
            return focusUrl(staff ? '/app/requests' : '/app/history', n.quote_id);
        case 'request_reminder':
        case 'request_escalation':
        case 'request_assigned':
        case 'request_reassigned':
            return focusUrl('/app/requests', n.quote_id);
        case 'in_review':
        case 'closed':
            return focusUrl('/app/history', n.quote_id);
        case 'enquiry_submitted':
        case 'enquiry_replied':
        case 'enquiry_marked_replied':
        case 'enquiry_assigned':
        case 'enquiry_reassigned':
        case 'enquiry_reminder':
            return focusUrl('/app/enquiries', d.enquiry_id);
        case 'cart_reminder':
        case 'quote_suggestion':
            return '/app/quotes';
        case 'data_quality':
            return '/app/settings';
        case 'boiler_alert':
            return d.boiler_id ? `/app?boiler=${d.boiler_id}&tab=dashboard&sub=alerts` : '/app';
        case 'indicator_escalation':
            return d.boiler_id ? `/app?boiler=${d.boiler_id}&tab=dashboard&sub=indicators` : '/app';
        default:
            return '/app/history';
    }
}

export async function openNotification(
    supabase: SupabaseClient,
    n: NotificationLike,
    role: string | null | undefined
): Promise<void> {
    if (!n.is_read) {
        await supabase.from('notifications').update({ is_read: true }).eq('id', n.id);
        await invalidateAll();
    }
    let href = notificationHref(n, role);
    if (href.includes('focus=')) href += `&t=${Date.now()}`;
    await goto(href);
}
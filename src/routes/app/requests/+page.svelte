<script lang="ts">
    import { invalidateAll, goto } from "$app/navigation";
    import { page } from "$app/state";
    import { tick, untrack } from "svelte";
    import { flashCard } from "$lib/deeplink";
    import { addToast } from "$lib/stores/toast";
    import SearchFilter from "$lib/components/SearchFilter.svelte";
    import { emptyFilters, matches } from "$lib/filters";
    import SlaBadge from "$lib/components/SlaBadge.svelte";
    import { levelSince } from "$lib/sla";
    import { roleLabel } from "$lib/roles";
    import RequestTimeline from "$lib/components/RequestTimeline.svelte";
    import AssigneePicker from "$lib/components/AssigneePicker.svelte";
    import QueueScope from "$lib/components/QueueScope.svelte";
    import { assignErrorText, inScope, scopeCounts, type Scope } from "$lib/queue-scope";

    let { data } = $props();
    let working = $state<string | null>(null);
    let formError = $state<string | null>(null);
    let actionTaken = $state<Record<string, string>>({});
    let customerMessage = $state<Record<string, string>>({});
    const MAX_MESSAGE = 1000;
    let isDeveloper = $derived(data.profile?.role === 'developer');

    function attachList(q: any): { url: string; name: string }[] {
        if (Array.isArray(q.attachments) && q.attachments.length) return q.attachments;
        if (q.attachment_url) return [{ url: q.attachment_url, name: q.attachment_name ?? 'Download file' }];
        return [];
    }

    let source = $derived(data.openQuotes);

    let filters = $state(emptyFilters());
    let searched = $derived(source.filter((q: any) => matches(filters, {
        search: [q.reference, q.customer?.company, q.customer?.full_name],
        status: q.status,
        region: q.customer?.region,
        date: q.created_at
    })));

    let meId = $derived<string | null>(data.profile?.id ?? null);
    let scope = $state<Scope>('all');
    let assigning = $state<string | null>(null);
    let assignedNow = $state<Record<string, string | null>>({});

    function assignedOf(q: any): string | null {
        return q.id in assignedNow ? assignedNow[q.id] : (q.assigned_to ?? null);
    }

    let counts = $derived(scopeCounts(searched.map(assignedOf), meId));
    let filtered = $derived(searched.filter((q: any) => inScope(scope, assignedOf(q), meId)));

    async function assign(q: any, assignee: string | null) {
        if (assignee === assignedOf(q)) return;
        assigning = q.id;
        const { error } = await data.supabase.rpc('assign_request', { p_quote_id: q.id, p_assignee: assignee });
        if (error) {
            assigning = null;
            addToast(assignErrorText(error.message), 'error');
            return;
        }

        assignedNow[q.id] = assignee;
        const who = assignee === meId ? 'you' : (data.assignees.find((s: any) => s.id === assignee)?.name ?? 'a colleague');
        addToast(assignee ? `${q.reference} assigned to ${who}.` : `${q.reference} is now unassigned.`);
        await invalidateAll();
        delete assignedNow[q.id];
        assigning = null;
    }

    let handledFocus = '';
    $effect(() => {
        const search = page.url.search;
        const id = page.url.searchParams.get('focus');
        if (!id || search === handledFocus) return;
        handledFocus = search;
        untrack(() => void focusQuote(id));
    });

    async function focusQuote(id: string) {
        if (!source.some((q: any) => q.id === id)) {
            addToast('That request is no longer awaiting action.', 'info');
            return;
        }
        filters = emptyFilters();
        scope = 'all';
        await tick();
        await flashCard(id);
    }

    function actorLabel(a: any): string {
        if (a.staff_name) return a.staff_name;
        return roleLabel(a.role) || 'Staff';
    }
    function when(ts: string): string {
        return new Date(ts).toLocaleString();
    }

    function cancel(q: any) {
        actionTaken[q.id] = '';
        formError = null;
        goto('/app');
    }

    async function close(q: any) {
        formError = null;
        const text = (actionTaken[q.id] ?? '').trim();
        if (!text) { formError = q.id; return; }

        working = q.id;
        const { data: resp, error } = await data.supabase.functions.invoke('approve-quote', {
            body: {
                quote_id: q.id,
                action: 'close',
                action_taken: text,
                customer_message: (customerMessage[q.id] ?? '').trim()
            }
        });
        working = null;

        if (error || resp?.error) {
            addToast(resp?.error ?? error?.message ?? 'Action could not be completed.', 'error');
        } else if (resp?.status === 'closed') {
            addToast(`${q.reference} closed.${notifyNote(resp?.notified)}`);
        } else {
            addToast('Action recorded.');
        }

        await invalidateAll();
    }

    function notifyNote(state: string | undefined): string {
        if (state === 'sent') return ' Customer e-mailed.';
        if (state === 'failed') return ' The customer e-mail could not be sent.';
        return '';
    }
</script>

<h1>Requests</h1>

<SearchFilter bind:filters regions={data.regions} showStatus={false} placeholder="Search by reference or customer..." />

{#if data.canClose && source.length > 0}
    <QueueScope bind:scope {counts} />
{/if}

{#if source.length === 0}
    <div class="card empty">No requests are awaiting action.</div>
{:else if filtered.length === 0}
    <div class="card empty">
        {#if scope === 'mine' && searched.length > 0}
            Nothing is assigned to you.
        {:else if scope === 'unassigned' && searched.length > 0}
            Every matching request is assigned.
        {:else}
            No requests match your filters.
        {/if}
    </div>
{:else}
    {#each filtered as q (q.id)}
        <div class="card quote" data-focus-id={q.id}>
            <div class="qhead">
                <div>
                    <strong class="reference">{q.reference}</strong>
                    <span class="status {q.status}">{q.status}</span>
                    <span class="sla-wrap"><SlaBadge since={levelSince(q)} weekdays /></span>
                </div>
                <small>{when(q.created_at)}</small>
            </div>

            <RequestTimeline createdAt={q.created_at} />

            <div class="customer">
                {#if q.customer.company || q.customer.full_name}
                    {#if q.customer.company}<p class="cus-info">Company: <strong>{q.customer.company}</strong></p>{/if}
                    {#if q.customer.full_name}<p class="cus-info">Name: <strong>{q.customer.full_name}</strong></p>{/if}
                {:else}
                    <span>Unknown customer</span>
                {/if}
            </div>

            <AssigneePicker
                value={assignedOf(q)}
                staff={data.assignees}
                {meId}
                currentName={q.assigned_to_name}
                readonly={!data.canClose}
                busy={assigning === q.id}
                onassign={(id) => assign(q, id)} />

            <table class="parts-list">
                <thead>
                    <tr>
                        <th>Part Number</th>
                        <th>Part Name</th>
                        <th>Boiler</th>
                        <th>Quantity</th>
                    </tr>
                </thead>
                <tbody>
                    {#each q.quote_items as it}
                        <tr>
                            <td>{it.part_number}</td>
                            <td class="name">{it.part_name}</td>
                            <td>{it.boiler_code}</td>
                            <td>{it.quantity}</td>
                        </tr>
                    {/each}
                </tbody>
            </table>

            {#if q.notes}<p class="notes"><em>Customer notes:</em> {q.notes}</p>{/if}
            {#if attachList(q).length}
                <div class="attachment">
                    <em>Attachment{attachList(q).length > 1 ? 's' : ''}:</em>
                    <ul class="attach-links">
                        {#each attachList(q) as a (a.url)}
                            <li><a href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a></li>
                        {/each}
                    </ul>
                </div>
            {/if}

            {#if q.approvals.length}
                <div class="prior">
                    <span class="prior-title">Earlier actions</span>
                    {#each q.approvals as a}
                        <div class="prior-row">
                            <p class="prior-head">
                                <span class="prior-who"><strong>{actorLabel(a)}</strong></span>
                                <span class="prior-when">{when(a.created_at)}</span>
                            </p>
                            <p class="prior-action"><strong>Action Taken:</strong> {a.action_taken ?? '—'}</p>
                        </div>
                    {/each}
                </div>
            {/if}

            <label class="action-field">
                <p class="field-label">Action Taken <span class="req">*</span></p>
                <textarea
                    rows="3"
                    placeholder="Describe the action you have taken..."
                    bind:value={actionTaken[q.id]}
                    disabled={!data.canClose}
                ></textarea>
                <small class="field-help">Internal note. Customers do not see this.</small>
            </label>

            <label class="action-field">
                <p class="field-label">Message to customer <span class="opt">(optional)</span></p>
                <textarea
                    rows="2"
                    maxlength={MAX_MESSAGE}
                    placeholder="Shown to the customer and included in the closing e-mail..."
                    bind:value={customerMessage[q.id]}
                    disabled={!data.canClose}
                ></textarea>
            </label>

            {#if formError === q.id}
                <p class="form-err">Action Taken is required before closing this request.</p>
            {/if}

            <div class="actions">
                <button class="btn-primary" disabled={!data.canClose || working === q.id} onclick={() => close(q)}>
                    {working === q.id ? 'Processing...' : 'Close'}
                </button>
                <button class="btn-ghost" disabled={!data.canClose || working === q.id} onclick={() => cancel(q)}>
                    Cancel
                </button>
            </div>
            {#if isDeveloper}
                <p class="hint">Read-only for the developer role.</p>
            {/if}
        </div>
    {/each}
{/if}

<style>
    h1 {
        margin: 5px 0 15px;
    }

    .empty {
        padding: 36px;
        text-align: center;
        color: var(--bme-muted);
    }

    .quote {
        padding: 20px;
        margin-bottom: 16px;
    }

    .qhead {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 12px;
    }

    .qhead .status {
        margin-left: 10px;
    }

    .sla-wrap {
        margin-left: 10px;
    }

    .reference {
        font-size: 18px;
    }

    .status {
        text-transform: capitalize;
    }

    .customer {
        margin-bottom: 14px;
        font-size: 14px;
        display: flex;
        flex-direction: column;
        gap: 5px;
    }

    .customer strong {
        color: var(--bme-ink);
    }

    .customer span {
        color: var(--bme-muted);
    }

    .cus-info {
        margin: 0;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        font-size: 14px;
    }

    th {
        text-align: center;
        color: var(--bme-muted);
        font-size: 12px;
        text-transform: uppercase;
        padding: 6px 8px;
    }

    td {
        text-align: center;
        padding: 8px;
        border-top: 1px solid var(--bme-border);
        overflow-wrap: break-word;
    }

    .name {
        text-align: left;
    }

    .notes {
        margin: 12px 0;
        color: var(--bme-muted);
    }

    .attachment {
        margin: 0 0 12px;
        color: var(--bme-muted);
    }

    .attachment a {
        color: var(--bme-dark-blue);
        font-weight: 600;
        word-break: break-all;
    }

    .attach-links {
        margin: 4px 0 0;
        padding-left: 18px;
    }

    .attach-links li {
        margin: 2px 0;
    }

    .attach-links:hover {
        text-decoration: underline;
        text-decoration-color: var(--bme-dark-blue);
    }

    .prior {
        margin-top: 14px;
        padding: 12px 14px;
        background-color: var(--bme-surface-2);
        border: 1px solid var(--bme-border);
        border-radius: 8px;
    }

    .prior-title {
        display: block;
        font-size: 12px;
        text-transform: uppercase;
        color: var(--bme-muted);
        margin-bottom: 8px;
    }

    .prior-row {
        margin: 0 0 10px;
    }

    .prior-row:last-child {
        margin-bottom: 0;
    }

    .prior-head {
        margin: 0 0 2px;
        font-size: 14px;
        color: var(--bme-ink);
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .prior-who {
        display: inline-flex;
        align-items: center;
        gap: 8px;
    }

    .prior-when {
        color: var(--bme-muted);
        font-size: 12.5px;
        font-weight: 400;
    }

    .prior-action {
        margin: 0;
        font-size: 14px;
        color: var(--bme-ink);
    }

    .action-field {
        display: block;
        margin-top: 16px;
    }

    .field-label {
        margin: 0 0 6px;
        font-size: 13px;
        font-weight: 600;
        color: var(--bme-ink);
    }

    .req {
        color: var(--bme-red);
    }

    .opt {
        color: var(--bme-muted);
        font-weight: 400;
    }

    .field-help {
        display: block;
        margin-top: 4px;
        font-size: 12px;
        color: var(--bme-muted);
    }

    .action-field textarea {
         width: 100%;
        }

    .form-err {
        color: var(--bme-red);
        margin: 10px 0 0;
        font-size: 14px;
    }

    .actions {
        display: flex;
        gap: 10px;
        margin-top: 14px;
    }

    .status.open {
        background-color: #e7f0f8;
        color: #004b8d;
    }

    .status.closed {
        background-color: #e4f3d8;
        color: #2f5e18;
    }

    textarea:disabled {
        opacity: 0.6;
    }

    .btn-primary:disabled {
        background: var(--bme-dark-blue);
        opacity: 0.6;
        cursor: default;
    }

    .btn-ghost:disabled {
        background: transparent;
        opacity: 0.6;
        cursor: default;
    }

    .hint {
        margin: 10px 0 0;
        font-size: 13px;
        color: var(--bme-muted);
    }

    @media (max-width: 640px) {
        .quote {
            padding: 16px;
        }

        .qhead {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
        }

        .qhead > div {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
        }

        .qhead > div .status {
            margin-left: 0;
        }

        .sla-wrap {
            flex-basis: 100%;
            margin-left: 0;
        }

        .qhead small {
            margin-top: 4px;
        }

        .prior-head {
            flex-direction: column;
            align-items: flex-start;
            gap: 2px;
        }

        .prior-when {
            order: -1;
        }

        .actions {
            flex-wrap: wrap;
        }

        table {
            font-size: 13px;
        }

        th, td {
            padding: 6px;
        }
    }

    @media (max-width: 768px) {
        .quote {
            padding: 14px;
            margin-bottom: 12px;
        }
    }
</style>
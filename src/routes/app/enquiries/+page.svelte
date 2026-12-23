<script lang="ts">
    import { Mail, Plus } from "@lucide/svelte";
    import { invalidateAll } from "$app/navigation";
    import { page as route } from "$app/state";
    import { tick, untrack } from "svelte";
    import { flashCard } from "$lib/deeplink";
    import { applyAction, enhance } from "$app/forms";
    import type { SubmitFunction } from "@sveltejs/kit";
    import { addToast } from "$lib/stores/toast";
    import Modal from "$lib/components/admin/Modal.svelte";
    import Pagination from "$lib/components/admin/Pagination.svelte";
    import SearchFilter from "$lib/components/SearchFilter.svelte";
    import { emptyFilters, isActive, matches } from "$lib/filters";
    import AssigneePicker from "$lib/components/AssigneePicker.svelte";
    import QueueScope from "$lib/components/QueueScope.svelte";
    import { assignErrorText, inScope, scopeCounts, type Scope } from "$lib/queue-scope";

    let { data } = $props();
    let filters = $state(emptyFilters());
    let tab = $state<'unreplied' | 'replied'>('unreplied');
    let busy = $state<Set<string>>(new Set());
    let isDeveloper = $derived(data.profile?.role === 'developer');
    let isCustomer = $derived(data.view === 'customer');
    let picking = $state<string | null>(null);
    let pickQuery = $state('');

    let pickMatches = $derived.by(() => {
        const q = pickQuery.trim().toLowerCase();
        if (!q) return data.parts.slice(0, 8);
        return data.parts
            .filter((p: any) => `${p.part_number} ${p.name}`.toLowerCase().includes(q))
            .slice(0, 8);
    });

    let filtered = $derived(data.enquiries.filter((e: any) => matches(filters, {
        search: [e.name, e.email, e.company, e.subject, e.message],
        date: e.created_at
    })));

    let meId = $derived<string | null>(data.profile?.id ?? null);
    let scope = $state<Scope>('all');
    let assigning = $state<string | null>(null);
    let assignedNow = $state<Record<string, string | null>>({});

    function assignedOf(e: any): string | null {
        return e.id in assignedNow ? assignedNow[e.id] : (e.assigned_to ?? null);
    }

    let counts = $derived(scopeCounts(filtered.filter((e: any) => !e.replied_at).map(assignedOf), meId));
    let scoped = $derived(filtered.filter((e: any) => inScope(scope, assignedOf(e), meId)));

    let unreplied = $derived(scoped.filter((e: any) => !e.replied_at));
    let replied = $derived(scoped.filter((e: any) => e.replied_at));

    async function assign(e: any, assignee: string | null) {
        if (assignee === assignedOf(e)) return;
        assigning = e.id;
        const { error } = await data.supabase.rpc('assign_enquiry', { p_enquiry_id: e.id, p_assignee: assignee });
        if (error) {
            assigning = null;
            addToast(assignErrorText(error.message), 'error');
            return;
        }

        assignedNow[e.id] = assignee;
        const who = assignee === meId ? 'you' : (data.assignees.find((s: any) => s.id === assignee)?.name ?? 'a colleague');
        addToast(assignee ? `Enquiry from ${e.name} assigned to ${who}.` : `Enquiry from ${e.name} is now unassigned.`);
        await invalidateAll();
        delete assignedNow[e.id];
        assigning = null;
    }
    let list = $derived(isCustomer ? filtered : tab === 'unreplied' ? unreplied : replied);

    const PAGE_SIZE = 10;
    let page = $state(1);

    $effect(() => {
        filters.q;
        filters.from;
        filters.to;
        tab;
        page = 1;
    });

    let totalPages = $derived(Math.max(1, Math.ceil(list.length / PAGE_SIZE)));
    let curPage = $derived(Math.min(page, totalPages));
    let pagedList = $derived(list.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE));

    function when(ts: string): string {
        return new Date(ts).toLocaleString();
    }

    let handledFocus = '';
    $effect(() => {
        const search = route.url.search;
        const id = route.url.searchParams.get('focus');
        if (!id || search === handledFocus) return;
        handledFocus = search;
        untrack(() => void focusEnquiry(id));
    });

    async function focusEnquiry(id: string) {
        const target = data.enquiries.find((e: any) => e.id === id);
        if (!target) {
            addToast('That enquiry could not be found.', 'info');
            return;
        }
        filters = emptyFilters();
        scope = 'all';
        if (!isCustomer) tab = target.replied_at ? 'replied' : 'unreplied';
        await tick();
        const at = list.findIndex((e: any) => e.id === id);
        page = Math.floor(Math.max(0, at) / PAGE_SIZE) + 1;
        await tick();
        await flashCard(id);
    }

    let showCreate = $state(false);
    let creating = $state(false);
    let newSubject = $state('');
    let newMessage = $state('');
    let createErr = $state('');
    let createField = $state('');

    function openCreate() {
        newSubject = '';
        newMessage = '';
        createErr = '';
        createField = '';
        showCreate = true;
    }

    function closeCreate() {
        if (!creating) showCreate = false;
    }

    const submitCreate: SubmitFunction = () => {
        creating = true;
        createErr = '';
        createField = '';
        return async ({ result }) => {
            creating = false;
            if (result.type === 'success') {
                showCreate = false;
                await invalidateAll();
                addToast('Your enquiry has been submitted.');
            } else if (result.type === 'failure') {
                createErr = (result.data as any)?.error ?? 'Sorry, your enquiry could not be sent. Please try again.';
                createField = (result.data as any)?.field ?? '';
            } else {
                await applyAction(result);
            }
        };
    };

    async function saveResolution(
        e: any,
        resolution: 'part_identified' | 'no_part_needed' | 'not_applicable',
        partId: string | null
    ) {
        if (busy.has(e.id) || isDeveloper) return;
        busy = new Set(busy).add(e.id);

        const { error } = await data.supabase
            .from('enquiries')
            .update({
                resolution,
                resolved_part_id: partId,
                resolved_by: data.profile?.id ?? null,
                resolved_at: new Date().toISOString()
            })
            .eq('id', e.id);

        const next = new Set(busy);
        next.delete(e.id);
        busy = next;
        picking = null;
        pickQuery = '';

        if (error) {
            addToast(`Could not save resolution: ${error.message}`, 'error');
            return;
        }
        await invalidateAll();
        addToast('Enquiry resolution saved.');
    }

    async function markAsReplied(e: any) {
        if (busy.has(e.id)) return;
        busy = new Set(busy).add(e.id);

        const { error } = await data.supabase
            .from('enquiries')
            .update({
                replied_at: new Date().toISOString(),
                replied_by: data.profile?.id ?? null
            })
            .eq('id', e.id);

        const next = new Set(busy);
        next.delete(e.id);
        busy = next;

        if (error) {
            addToast(`Could not mark as replied: ${error.message}`, 'error');
            return;
        }
        await invalidateAll();
        addToast('Enquiry marked as replied.');
    }
</script>

<div class="title-row">
    <h1>Enquiries</h1>
    {#if isCustomer}
        <button type="button" class="btn-primary create-btn" onclick={openCreate}>
            <Plus size={16} /> Create Enquiry
        </button>
    {/if}
</div>

<SearchFilter
    bind:filters
    showStatus={false}
    showRegion={false}
    placeholder={isCustomer ? 'Search by subject or message...' : 'Search by name, e-mail, company, subject, or message...'} />

{#if isCustomer}
    {#if data.enquiries.length === 0}
        <div class="card empty">No enquiries submitted yet</div>
    {:else if list.length === 0}
        <div class="card empty">No enquiries matched your filters.</div>
    {:else}
        {#each pagedList as e (e.id)}
            <div class="card enquiry" data-focus-id={e.id}>
                <div class="ehead">
                    <strong class="esubject">{e.subject || '(No subject)'}</strong>
                    <div class="emeta">
                        <small>{when(e.created_at)}</small>
                        {#if e.replied_at}
                            <span class="status closed">Replied</span>
                        {:else}
                            <span class="status pending">Awaiting reply</span>
                        {/if}
                    </div>
                </div>
                <p class="message">{e.message}</p>
            </div>
        {/each}
        <div class="pg-wrap">
            <Pagination total={list.length} page={curPage} pageSize={PAGE_SIZE} onpage={(p) => (page = p)} />
        </div>
    {/if}
{:else if data.enquiries.length === 0}
    <div class="card empty">No enquiries have been received yet.</div>
{:else}
    <div class="tabbar">
        <button class="tab" class:active={tab === 'unreplied'} onclick={() => (tab = 'unreplied')}>Unreplied ({unreplied.length})</button>
        <button class="tab" class:active={tab === 'replied'} onclick={() => (tab = 'replied')}>Replied ({replied.length})</button>
    </div>
    {#if !isDeveloper}
        <QueueScope bind:scope {counts} />
    {/if}
    {#if list.length === 0}
        <div class="card empty">
            {#if scope === 'mine'}
                Nothing is assigned to you here.
            {:else if scope === 'unassigned'}
                No unassigned enquiries here.
            {:else if isActive(filters)}
                No enquiries matched your filters.
            {:else if tab === 'unreplied'}
                No unreplied enquiries.
            {:else}
                No replied enquiries yet.
            {/if}
        </div>
    {:else}
        {#each pagedList as e (e.id)}
            <div class="card enquiry" data-focus-id={e.id}>
                <div class="ehead">
                    <div class="who">
                        <strong class="ename">{e.name}</strong>
                        {#if e.company}<span class="company">{e.company}</span>{/if}
                        {#if e.source === 'customer'}<span class="tag customer">Customer</span>{/if}
                        {#if e.source !== 'customer'}<span class="tag guest">Guest</span>{/if}
                    </div>
                    <div class="emeta">
                        <small>{when(e.created_at)}</small>
                        {#if e.replied_at}
                            <small class="replied-on">
                                {e.replied_by_name
                                    ? `Marked as replied by ${e.replied_by_name} on ${when(e.replied_at)}`
                                    : `Marked as replied on ${when(e.replied_at)}`}
                            </small>
                        {/if}
                    </div>
                </div>
                <p class="email"><Mail size={14} /> {e.email}</p>
                {#if e.subject}<p class="subject">{e.subject}</p>{/if}
                <p class="message">{e.message}</p>
                {#if !e.replied_at}
                    <AssigneePicker
                        value={assignedOf(e)}
                        staff={data.assignees}
                        {meId}
                        currentName={e.assigned_to_name}
                        readonly={isDeveloper}
                        busy={assigning === e.id}
                        onassign={(id) => assign(e, id)} />
                {/if}
                <div class="actions">
                    {#if !e.replied_at}
                        <a
                            href={isDeveloper ? undefined : `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(e.email)}&subject=${encodeURIComponent('Re: Your enquiry to Boilermech')}`}
                            target="_blank"
                            rel="noopener"
                            class="btn-primary reply"
                            class:disabled={isDeveloper}
                            aria-disabled={isDeveloper}
                            tabindex={isDeveloper ? -1 : undefined}>
                            Reply
                        </a>
                        <button class="mark-btn" onclick={() => markAsReplied(e)} disabled={isDeveloper || busy.has(e.id)}>
                            {busy.has(e.id) ? 'Saving…' : 'Mark as replied'}
                        </button>
                    {/if}
                </div>

                <div class="resolution">
                    {#if e.resolution === 'part_identified' && e.resolved_part_number}
                        <span class="rlabel">Resolved to</span>
                        <strong class="rpart">{e.resolved_part_number}</strong>
                        <span class="rname">{e.resolved_part_name}</span>
                        {#if !isDeveloper}
                            <button class="rchange" onclick={() => (picking = e.id)}>Change</button>
                        {/if}
                    {:else if e.resolution === 'no_part_needed'}
                        <span class="rtag">No part needed</span>
                        {#if !isDeveloper}
                            <button class="rchange" onclick={() => (picking = e.id)}>Change</button>
                        {/if}
                    {:else if e.resolution === 'not_applicable'}
                        <span class="rtag muted-tag">Not applicable</span>
                        {#if !isDeveloper}
                            <button class="rchange" onclick={() => (picking = e.id)}>Change</button>
                        {/if}
                    {:else if picking !== e.id}
                        <span class="rlabel">Which part did this turn out to need?</span>
                        {#if !isDeveloper}
                            <button class="rbtn" onclick={() => (picking = e.id)}>Tag a part</button>
                            <button class="rbtn" disabled={busy.has(e.id)} onclick={() => saveResolution(e, 'no_part_needed', null)}>
                                No part needed
                            </button>
                            <button class="rbtn" disabled={busy.has(e.id)} onclick={() => saveResolution(e, 'not_applicable', null)}>
                                Not applicable
                            </button>
                        {/if}
                    {/if}

                    {#if picking === e.id}
                        <div class="picker">
                            <input type="search" placeholder="Search the catalogue..." bind:value={pickQuery} />
                            {#each pickMatches as p (p.id)}
                                <button class="pick" onclick={() => saveResolution(e, 'part_identified', p.id)}>
                                    <strong>{p.part_number}</strong> <span>{p.name}</span>
                                </button>
                            {/each}
                            {#if pickMatches.length === 0}
                                <p class="nomatch">No matching parts.</p>
                            {/if}
                            <button class="cancel" onclick={() => { picking = null; pickQuery = ''; }}>Cancel</button>
                        </div>
                    {/if}
                </div>

                {#if isDeveloper}
                    <p class="hint">Read-only for the developer role.</p>
                {/if}
            </div>
        {/each}
        <div class="pg-wrap">
            <Pagination total={list.length} page={curPage} pageSize={PAGE_SIZE} onpage={(p) => (page = p)} />
        </div>
    {/if}
{/if}

{#if showCreate}
    <Modal title="Create Enquiry" onclose={closeCreate}>
        <form class="adm-form create-form" method="POST" action="?/create" use:enhance={submitCreate}>
            <label class="full">
                <span>Subject <i class="required">*</i></span>
                <input
                    name="subject"
                    type="text"
                    maxlength="150"
                    required
                    autocomplete="off"
                    bind:value={newSubject}
                    class:invalid={createField === 'subject'} />
            </label>
            <label class="full">
                <span>Message <i class="required">*</i></span>
                <textarea
                    name="message"
                    rows="6"
                    maxlength="5000"
                    required
                    placeholder="How can we help?"
                    bind:value={newMessage}
                    class:invalid={createField === 'message'}></textarea>
            </label>
            {#if createErr}<p class="adm-err" role="alert">{createErr}</p>{/if}
            <div class="adm-form-actions">
                <button type="button" class="btn-ghost" onclick={closeCreate} disabled={creating}>Cancel</button>
                <button type="submit" class="btn-primary" disabled={creating}>{creating ? 'Submitting...' : 'Submit'}</button>
            </div>
        </form>
    </Modal>
{/if}

<style>
    .pg-wrap :global(.pager) {
        margin-top: 16px;
    }

    h1 { 
        margin: 5px 0 15px;
    }

    .title-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin: 5px 0 15px;
    }

    .title-row h1 {
        margin: 0;
    }

    .create-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 600;
    }

    .who {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0;
    }

    .tag {
        margin-left: 10px;
        padding: 3px 10px;
        border: 1px solid transparent;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.3;
    }

    .tag.customer {
        background-color: #e4f3d8;
        border-color: #c3e3ab;
        color: #2f5e18;
    }

    .tag.guest {
        background-color: #e7f0f8;
        border-color: #bcd6ec;
        color: #004b8d;
    }

    :global(:root[data-theme='dark']) .tag.customer {
        background-color: #1e3212;
        border-color: #2f5e18;
        color: #9adf6c;
    }

    :global(:root[data-theme='dark']) .tag.guest {
        background-color: #16283a;
        border-color: #24476a;
        color: #7cb8ea;
    }

    .esubject {
        font-size: 16px;
        color: var(--bme-ink);
        overflow-wrap: anywhere;
    }

    .subject {
        margin: 12px 0 0;
        font-size: 14.5px;
        font-weight: 700;
        color: var(--bme-ink);
        overflow-wrap: anywhere;
    }

    .subject + .message {
        margin-top: 4px;
    }

    .required {
        font-style: normal;
        color: var(--bme-red);
    }

    .create-form label input,
    .create-form label textarea {
        margin-top: 0;
    }

    .create-form textarea {
        resize: vertical;
        min-height: 130px;
    }
 
    .tabbar {
        display: inline-flex;
        gap: 8px;
        margin-bottom: 16px;
        flex-wrap: wrap;
    }

    .tab {
        padding: 9px 20px;
        border: 1px solid var(--bme-border);
        border-radius: 8px;
        font-weight: 700;
        background-color: var(--bme-surface);
        color: var(--bme-muted);
        cursor: pointer;
        transition: background-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
    }

    .tab.active {
        background: var(--bme-dark-blue);
        color: #ffffff;
        border-color: var(--bme-dark-blue);
    }

    .tab:hover {
        border-color: var(--bme-dark-blue);
    }
 
    .empty {
        padding: 36px;
        text-align: center;
        color: var(--bme-muted);
    }
 
    .enquiry {
        padding: 18px 20px;
        margin-bottom: 14px;
    }
 
    .ehead {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 12px;
        margin-bottom: 6px;
    }
 
    .ename {
        font-size: 16px;
        color: var(--bme-ink);
    }
 
    .company {
        margin-left: 10px;
        font-size: 13px;
        color: var(--bme-muted);
    }

    .emeta {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 5px;
        flex: 0 0 auto;
    }
 
    .ehead small {
        flex: 0 0 auto;
        color: var(--bme-muted);
        font-size: 12.5px;
    }

    .emeta .replied-on {
        flex: 0 0 auto;
        color: var(--bme-muted);
        font-size: 12.5px;
        font-weight: 600;
    }
 
    .email {
        display: inline-flex;
        align-items: center;
        margin: 0;
        gap: 6px;
        font-size: 13.5px;
        font-weight: 600;
        color: var(--bme-dark-blue);
        text-decoration: none;
    }
 
    .message {
        margin: 12px 0;
        font-size: 14px;
        color: var(--bme-ink);
        line-height: 1.55;
        white-space: pre-line;
    }
 
    .actions {
        margin-top: 14px;
        padding-top: 10px;
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
    }
 
    .reply.disabled {
        opacity: 0.55;
        pointer-events: none;
        cursor: default;
    }

    .reply {
        font-family: inherit;
        font-size: 14px;
        cursor: pointer;
        border: none;
        border-radius: 8px;
        font-weight: 600;
        padding: 8px 12px;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
    }

    .mark-btn {
        font-family: inherit;
        cursor: pointer;
        border: 1px solid var(--bme-dark-blue);
        background-color: var(--bme-surface);
        color: var(--bme-dark-blue);
        border-radius: 8px;
        font-weight: 600;
        padding: 8px 12px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: background-color var(--t-fast) var(--ease);
    }

    .mark-btn:hover:not(:disabled) {
        background-color: #eaeff3;
    }

    .mark-btn:disabled {
        opacity: 0.6;
        cursor: default;
    }

    .hint {
        margin: 10px 0 0;
        font-size: 13px;
        color: var(--bme-muted);
    }

    
    .resolution {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        flex-wrap: wrap;
        margin-top: 0.75rem;
        padding-top: 0.65rem;
        border-top: 1px solid var(--bme-border, #e5e7eb);
        font-size: 0.82rem;
    }

    .rlabel {
        color: var(--bme-muted, #6b7280);
        font-size: 0.78rem;
    }

    .rpart {
        color: var(--bme-green, #6CB33F);
        font-weight: 700;
    }

    .rname {
        color: var(--bme-muted, #6b7280);
    }

    .rtag {
        background: #e8f2e0;
        color: #3f6212;
        padding: 0.1rem 0.45rem;
        border-radius: 999px;
        font-size: 0.75rem;
        font-weight: 600;
    }

    .rtag.muted-tag {
        background: #f3f4f6;
        color: #6b7280;
    }

    .rbtn,
    .rchange {
        border: 1px solid var(--bme-border, #d1d5db);
        background: #fff;
        border-radius: 6px;
        padding: 0.25rem 0.6rem;
        font-size: 0.78rem;
        color: #374151;
        cursor: pointer;
    }

    .rbtn:hover:not(:disabled),
    .rchange:hover { background: #f9fafb; }
    .rbtn:disabled { opacity: 0.45; cursor: not-allowed; }

    .rchange {
        border: none;
        color: var(--bme-muted, #6b7280);
        text-decoration: underline;
        padding: 0.2rem 0.3rem;
    }

    .picker {
        width: 100%;
        border: 1px solid var(--bme-border, #e5e7eb);
        border-radius: 8px;
        padding: 0.5rem;
        margin-top: 0.35rem;
    }

    .picker input {
        width: 100%;
        padding: 0.35rem 0.5rem;
        border: 1px solid var(--bme-border, #d1d5db);
        border-radius: 6px;
        font-size: 0.83rem;
        margin-bottom: 0.4rem;
    }

    .pick {
        display: block;
        width: 100%;
        text-align: left;
        border: none;
        background: none;
        padding: 0.35rem 0.4rem;
        border-radius: 4px;
        font-size: 0.83rem;
        cursor: pointer;
    }

    .pick:hover { background: #f3f4f6; }
    .pick span { color: var(--bme-muted, #6b7280); margin-left: 0.4rem; }

    .nomatch {
        color: var(--bme-muted, #6b7280);
        font-size: 0.8rem;
        padding: 0.3rem 0.4rem;
        margin: 0;
    }

    .cancel {
        margin-top: 0.3rem;
        border: none;
        background: none;
        color: var(--bme-muted, #6b7280);
        font-size: 0.78rem;
        cursor: pointer;
        padding: 0.2rem 0.4rem;
    }
 
    @media (max-width: 640px) {
        .tabbar {
            width: 100%;
            justify-content: space-between;
        }

        .tab {
            width: 48%;
        }

        .enquiry { 
            padding: 16px; 
        }

        .ehead { 
            flex-direction: column; 
            align-items: flex-start; 
            gap: 4px; 
        }

        .emeta {
            align-items: flex-start;
        }

        .create-btn {
            width: 100%;
            justify-content: center;
        }
    }

    @media (max-width: 768px) {
        .rbtn,
        .rchange {
            min-height: 40px;
        }
    }
</style>
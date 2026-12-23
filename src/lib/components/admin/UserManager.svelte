<script lang="ts">
    import { stackable } from '$lib/actions/stackable';
    import { invalidateAll } from "$app/navigation";
    import { addToast } from "$lib/stores/toast";
    import type { SupabaseClient } from "@supabase/supabase-js";
    import Modal from "./Modal.svelte";
    import Pagination from "./Pagination.svelte";
    import { Search, Plus, Trash2 } from "@lucide/svelte";
    import { untrack } from "svelte";
    import { RowSelection } from "$lib/selection.svelte";
    import RowCheckbox from "./RowCheckbox.svelte";
    import BulkDeleteModal from "./BulkDeleteModal.svelte";
    import { ROLE_OPTIONS, isCustomerRole, hasJobDetails, PAGE_OPTIONS, defaultPages, availablePages, userPages, STAFF_ONLY_PAGES, PROJECT_TAB_OPTIONS, defaultProjectTabs, userProjectTabs } from "$lib/roles";
    import { nextSort, sortRows, type SortState } from "$lib/table-sort";
    import SortHeader from "./SortHeader.svelte";
    import { logAction, activityLabel } from "$lib/activity";

    let {
        users,
        supabase,
        projects = [],
        customerProjects = [],
        currentUserId = ''
    }: {
        users: any[];
        supabase: SupabaseClient;
        projects?: any[];
        customerProjects?: any[];
        currentUserId?: string;
    } = $props();

    const ROLES = ROLE_OPTIONS;

    function deleteBlock(u: any): string | null {
        if (u.role === 'developer') return 'Developer accounts cannot be deleted';
        if (u.id === currentUserId) return 'You cannot delete your own account';
        return null;
    }
    function roleLabel(r: string): string {
        return ROLES.find((x) => x.value === r)?.label ?? r ?? '—';
    }

    function lastSignIn(ts: string | null | undefined): string {
        if (!ts) return '—';
        const d = new Date(ts);
        if (isNaN(d.getTime())) return '—';
        const p2 = (n: number) => String(n).padStart(2, '0');
        return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    }

    let assignedByUser = $derived.by(() => {
        const m: Record<string, string[]> = {};
        for (const a of customerProjects) (m[a.user_id] ??= []).push(a.project_id);
        return m;
    });

    let sortedProjects = $derived(
        [...projects].sort((a: any, b: any) => (a.project_no ?? '').localeCompare(b.project_no ?? ''))
    );

    function toggleProject(id: string) {
        const set = new Set<string>(form.project_ids ?? []);
        if (set.has(id)) set.delete(id); else set.add(id);
        form.project_ids = [...set];
    }

    function togglePage(key: string) {
        if (!allowedPages.has(key)) return;
        const set = new Set<string>(form.pages ?? []);
        if (set.has(key)) set.delete(key); else set.add(key);
        form.pages = PAGE_OPTIONS.map((p) => p.key).filter((k) => set.has(k));
    }

    function toggleTab(key: string) {
        const set = new Set<string>(form.project_tabs ?? []);
        if (set.has(key)) set.delete(key); else set.add(key);
        form.project_tabs = PROJECT_TAB_OPTIONS.map((t) => t.key).filter((k) => set.has(k));
    }

    function onRoleChange(e: Event) {
        form.role = (e.currentTarget as HTMLSelectElement).value;
        form.pages = defaultPages(form.role || 'customer');
        form.project_tabs = defaultProjectTabs(form.role || 'customer');
    }

    const pageSize = 20;
    let search = $state('');
    let page = $state(1);
    let editing = $state<string | 'new' | null>(null);
    let deleting = $state<any | null>(null);
    let busy = $state(false);

    let resending = $state(false);
    let needTempPassword = $state(false);
    let newTempPassword = $state('');
    let editingUser = $derived(
        editing && editing !== 'new' ? (users.find((u: any) => u.id === editing) ?? null) : null
    );
    let canResend = $derived(!!editingUser && !editingUser.last_sign_in_at && !!editingUser.email);
    let err = $state('');
    let form = $state<any>({});
    let fieldErr = $state<Record<string, string>>({});

    let formRole = $derived(form.role || 'customer');
    let allowedPages = $derived(new Set<string>(availablePages(formRole)));

    let sort = $state<SortState>({ key: 'full_name', dir: 'asc' });
    const sortBy = {
        full_name: (u: any) => u.full_name,
        email: (u: any) => u.email,
        company: (u: any) => u.company,
        department: (u: any) => (hasJobDetails(u.role) ? u.department : null),
        position: (u: any) => (hasJobDetails(u.role) ? u.position : null),
        role: (u: any) => roleLabel(u.role),
        last_sign_in: (u: any) => (u.last_sign_in_at ? Date.parse(u.last_sign_in_at) : null)
    };
    function setSort(key: string) { sort = nextSort(sort, key); }

    let filtered = $derived(
        sortRows(
            users.filter((u: any) => {
                const q = search.trim().toLowerCase();
                if (!q) return true;
                return [u.full_name, u.email, u.company, u.department, u.position, roleLabel(u.role)]
                    .some((v: any) => (v ?? '').toString().toLowerCase().includes(q));
            }),
            sort,
            sortBy
        )
    );
    let total = $derived(filtered.length);
    let pages = $derived(Math.max(1, Math.ceil(total / pageSize)));
    let curPage = $derived(Math.min(page, pages));
    let paged = $derived(filtered.slice((curPage - 1) * pageSize, curPage * pageSize));

    $effect(() => { search; sort; page = 1; });

    const sel = new RowSelection();
    let bulkDeleting = $state(false);
    let pageIds = $derived(paged.filter((r: any) => !deleteBlock(r)).map((r: any) => r.id));
    let allOnPage = $derived(pageIds.length > 0 && pageIds.every((id: string) => sel.has(id)));
    let someOnPage = $derived(pageIds.some((id: string) => sel.has(id)));
    let selectedItems = $derived(users.filter((r: any) => sel.has(r.id)));
    $effect(() => {
        const valid = new Set<string>(users.map((r: any) => r.id));
        untrack(() => sel.prune(valid));
    });
    $effect(() => {
        search;
        untrack(() => sel.clear());
    });

    function blank() {
        return {
            full_name: '', email: '', password: '', company: '', role: '',
            department: '', position: '', project_ids: [], pages: defaultPages('customer'),
            project_tabs: defaultProjectTabs('customer'),
            send_invite: false
        };
    }
    function startNew() { form = blank(); err = ''; fieldErr = {}; editing = 'new'; }
    function startEdit(u: any) {
        form = {
            full_name: u.full_name ?? '', email: u.email ?? '', password: '',
            company: u.company ?? '', role: u.role ?? '',
            department: u.department ?? '', position: u.position ?? '',
            project_ids: [...(assignedByUser[u.id] ?? [])],
            pages: userPages(u),
            project_tabs: userProjectTabs(u)
        };
        err = ''; fieldErr = {}; needTempPassword = false; newTempPassword = ''; editing = u.id;
    }
    function cancel() { if (busy || resending) return; editing = null; err = ''; fieldErr = {}; }

    async function fnError(error: any, resp: any, fallback: string): Promise<string> {
        if (resp?.error) return resp.error;
        try {
            const body = await error?.context?.json?.();
            if (body?.error) return body.error;
        } catch { /* body not JSON */ }
        return error?.message ?? fallback;
    }

    async function resendInvitation() {
        if (!editingUser || resending || busy) return;
        const email: string = editingUser.email;
        if (needTempPassword && !newTempPassword.trim()) {
            err = 'Enter a temporary password.';
            return;
        }
        resending = true;
        err = '';

        const payload: any = { email };
        if (needTempPassword) {
            payload.password = newTempPassword;
            payload.reset = true;
        }
        const { data: resp, error } = await supabase.functions.invoke('send-user-invitation', { body: payload });
        if (error || resp?.error) {
            let code: string | undefined = resp?.code;
            if (!code) {
                try { code = (await (error as any)?.context?.json?.())?.code; } catch { /* body not JSON */ }
            }
            if (code === 'no_stored_password') {
                needTempPassword = true;
                err = 'The original temporary password was not saved for this user. Enter a new temporary password below; it will be set on the account and sent in the invitation e-mail.';
            } else {
                err = await fnError(error, resp, 'Could not send the invitation e-mail.');
            }
            resending = false;
            return;
        }
        resending = false;
        needTempPassword = false;
        newTempPassword = '';
        addToast(`Invitation e-mail resent to ${email}.`);
    }

    function validate(): boolean {
        const e: Record<string, string> = {};
        if (!form.full_name?.toString().trim()) e.full_name = 'Full name is required.';
        if (!form.email?.toString().trim()) e.email = 'E-mail is required.';
        if (editing === 'new' && !form.password) e.password = 'Temporary password is required.';
        if (!form.company?.toString().trim()) e.company = 'Company is required.';
        if (!form.role) e.role = 'Role is required.';
        if (isCustomerRole(form.role || 'customer') && (form.project_ids ?? []).length === 0) {
            e.project_ids = 'At least one project is required.';
        }
        if (isCustomerRole(form.role || 'customer') && (form.project_tabs ?? []).length === 0) {
            e.project_tabs = 'Select at least one tab.';
        }
        if (!(form.pages ?? []).some((k: string) => allowedPages.has(k))) {
            e.pages = 'Select at least one page.';
        }
        fieldErr = e;
        return Object.keys(e).length === 0;
    }

    async function save() {
        if (!validate()) return;
        busy = true; err = '';

        const action = editing === 'new' ? 'create' : 'update';
        const body: any = {
            action, email: form.email.trim(), full_name: form.full_name || null,
            company: form.company || null,
            role: form.role || 'customer'
        };
        const isCustomer = isCustomerRole(form.role || 'customer');
        body.department = isCustomer ? null : form.department?.trim() || null;
        body.position = isCustomer ? null : form.position?.trim() || null;
        body.pages = (form.pages ?? []).filter((k: string) => allowedPages.has(k));
        body.project_ids = isCustomer ? (form.project_ids ?? []) : [];
        body.project_tabs = isCustomer
            ? (form.project_tabs ?? [])
            : PROJECT_TAB_OPTIONS.map((t) => t.key);
        if (action === 'create') body.password = form.password;
        else body.id = editing;

        const { data: resp, error } = await supabase.functions.invoke('admin-users', { body });
        if (error || resp?.error) { busy = false; err = await fnError(error, resp, 'Operation failed.'); return; }
        logAction(action === 'create' ? 'user_created' : 'user_updated', { name: activityLabel(form.full_name || form.email) });

        let inviteResult: 'none' | 'sent' | string = 'none';
        if (action === 'create' && form.send_invite) {
            const { data: inv, error: invErr } = await supabase.functions.invoke('send-user-invitation', {
                body: { email: body.email, password: form.password }
            });
            inviteResult = invErr || inv?.error
                ? await fnError(invErr, inv, 'Unknown error.')
                : 'sent';
        }

        try {
            await invalidateAll();
        } finally {
            busy = false;
        }
        editing = null;

        if (inviteResult === 'sent') {
            addToast(`User added successfully. Invitation e-mail sent to ${body.email}.`);
        } else if (inviteResult !== 'none') {
            addToast(`User added successfully, but the invitation e-mail could not be sent: ${inviteResult}`, 'error', 9000);
        } else {
            addToast(action === 'create' ? 'User added successfully' : 'User updated successfully');
        }
    }

    async function confirmDelete() {
        busy = true; err = '';
        const { data: resp, error } = await supabase.functions.invoke('admin-users', {
            body: { action: 'delete', id: deleting.id }
        });
        if (error || resp?.error) { busy = false; err = await fnError(error, resp, 'Delete failed.'); return; }
        logAction('user_deleted', { name: activityLabel(deleting.full_name || deleting.email) });
        try {
            await invalidateAll();
        } finally {
            busy = false;
        }
        deleting = null;
        addToast('User deleted successfully');
    }

    async function confirmBulkDelete() {
        busy = true;
        err = '';
        const items = selectedItems.filter((x: any) => !deleteBlock(x));
        const failed: string[] = [];
        let done = 0;
        for (const x of items) {
            const { data: resp, error } = await supabase.functions.invoke('admin-users', {
                body: { action: 'delete', id: x.id }
            });
            if (error || resp?.error) {
                failed.push(`${x.full_name ?? x.email}: ${await fnError(error, resp, 'Delete failed.')}`);
                continue;
            }
            done++;
            sel.toggle(x.id, false);
            logAction('user_deleted', { name: activityLabel(x.full_name || x.email) });
        }
        try {
            await invalidateAll();
        } finally {
            busy = false;
        }
        if (failed.length === 0) {
            bulkDeleting = false;
            addToast(`${done} ${done === 1 ? 'user' : 'users'} deleted successfully`);
            return;
        }
        err = `${failed.length} could not be deleted — ${failed.join('; ')}`;
        if (done > 0) addToast(`${done} ${done === 1 ? 'user' : 'users'} deleted successfully`);
    }

</script>

<div class="adm-bar">
    <div class="searchbar card">
        <span class="search-ic"><Search size={16} /></span>
        <input class="adm-search" type="search" placeholder="Search users..." bind:value={search} />
    </div>
    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
        {#if sel.count > 0}
            <button class="btn-danger" style="display: inline-flex; align-items: center; gap: 8px;" onclick={() => { err = ''; bulkDeleting = true; }}>
                <Trash2 size={16} /> Delete selected ({sel.count})
            </button>
        {/if}
        <button class="btn-primary" onclick={startNew}>
            <Plus size={16} /> Add User
        </button>
    </div>
</div>

<div class="card" style="padding:14px; overflow:hidden;">
    {#if total === 0}
        <div class="adm-empty">No users found.</div>
    {:else}
        <table class="adm-table" use:stackable>
            <thead>
                <tr>
                    <th style="width: 40px; text-align: center;">
                        <RowCheckbox
                            checked={allOnPage}
                            indeterminate={someOnPage && !allOnPage}
                            label="Select all rows on this page"
                            onchange={(on) => sel.setMany(pageIds, on)}
                        />
                    </th>
                    <SortHeader label="Name" key="full_name" {sort} onsort={setSort} />
                    <SortHeader label="Email" key="email" {sort} onsort={setSort} />
                    <SortHeader label="Company" key="company" {sort} onsort={setSort} />
                    <SortHeader label="Department" key="department" {sort} onsort={setSort} />
                    <SortHeader label="Position" key="position" {sort} onsort={setSort} />
                    <SortHeader label="Role" key="role" {sort} onsort={setSort} />
                    <SortHeader label="Last Sign In" key="last_sign_in" {sort} onsort={setSort} />
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                {#each paged as u (u.id)}
                    <tr style={sel.has(u.id) ? 'background: var(--bme-hover);' : undefined}>
                        <td style="width: 40px; text-align: center; vertical-align: middle;">
                            <RowCheckbox
                                checked={sel.has(u.id)}
                                disabled={!!deleteBlock(u)}
                                title={deleteBlock(u) ?? undefined}
                                label="Select {u.full_name ?? u.email}"
                                onchange={(on) => sel.toggle(u.id, on)}
                            />
                        </td>
                        <td style="vertical-align: middle;"><strong>{u.full_name ?? '—'}</strong></td>
                        <td style="text-align: center; vertical-align: middle;">{u.email ?? '—'}</td>
                        <td style="text-align: center; vertical-align: middle;">{u.company ?? '—'}</td>
                        <td style="text-align: center; vertical-align: middle;">{(hasJobDetails(u.role) && u.department) || '—'}</td>
                        <td style="text-align: center; vertical-align: middle;">{(hasJobDetails(u.role) && u.position) || '—'}</td>
                        <td style="text-align: center; vertical-align: middle;">{roleLabel(u.role)}</td>
                        <td style="text-align: center; vertical-align: middle;">{lastSignIn(u.last_sign_in_at)}</td>
                        <td>
                            <div class="adm-actions">
                                <button class="adm-link" onclick={() => startEdit(u)}>Edit</button>
                                <button
                                    class="adm-link danger"
                                    onclick={() => (deleting = u)}
                                    disabled={!!deleteBlock(u)}
                                    title={deleteBlock(u) ?? undefined}
                                >Delete</button>
                            </div>
                        </td>
                    </tr>
                {/each}
            </tbody>
        </table>
    {/if}
</div>

{#if total > 0}
    <Pagination {total} page={curPage} {pageSize} onpage={(p) => (page = p)} compact />
{/if}

{#if editing !== null}
    <Modal title={editing === 'new' ? 'Add User' : 'Edit User'} onclose={cancel}>
        <div class="adm-form">
            <label>Full Name <span class="required">*</span><input bind:value={form.full_name} class:invalid={fieldErr.full_name} />
                {#if fieldErr.full_name}<span class="field-err">{fieldErr.full_name}</span>{/if}
            </label>
            <label>E-mail <span class="required">*</span><input type="email" bind:value={form.email} class:invalid={fieldErr.email} />
                {#if fieldErr.email}<span class="field-err">{fieldErr.email}</span>{/if}
            </label>
            {#if editing === 'new'}
                <label>Temporary Password <span class="required">*</span><input type="text" bind:value={form.password} class:invalid={fieldErr.password} />
                    {#if fieldErr.password}<span class="field-err">{fieldErr.password}</span>{/if}
                </label>
            {/if}
            <label>Company Name <span class="required">*</span><input bind:value={form.company} class:invalid={fieldErr.company} />
                {#if fieldErr.company}<span class="field-err">{fieldErr.company}</span>{/if}
            </label>
            <label>Role <span class="required">*</span>
                <select value={form.role} onchange={onRoleChange} class:invalid={fieldErr.role}>
                    {#each ROLES as r (r.value)}<option value={r.value}>{r.label}</option>{/each}
                </select>
                {#if fieldErr.role}<span class="field-err">{fieldErr.role}</span>{/if}
            </label>
            {#if hasJobDetails(formRole)}
                <label>Department<input bind:value={form.department} placeholder="e.g. Service" /></label>
                <label>Position<input bind:value={form.position} placeholder="e.g. Manager" /></label>
            {/if}
        </div>
        <div class="project-actions">
            {#if isCustomerRole(form.role || 'customer')}
                <div class="project-field">
                    <span class="pf-label">Project(s) <span class="required">*</span></span>
                    <div class="project-picker" class:invalid={fieldErr.project_ids}>
                        {#each sortedProjects as p (p.id)}
                            <label class="project-item">
                                <input type="checkbox" checked={(form.project_ids ?? []).includes(p.id)} onchange={() => toggleProject(p.id)} />
                                <span><strong>{p.project_no}</strong> {#if p.name} — {p.name}{/if}</span>
                            </label>
                        {/each}
                    </div>
                    <p class="project-hint">{(form.project_ids ?? []).length} selected.</p>
                    {#if fieldErr.project_ids}<span class="field-err">{fieldErr.project_ids}</span>{/if}
                </div>
                <div class="project-field">
                    <span class="pf-label">Project Tabs <span class="required">*</span></span>
                    <div class="project-picker page-picker" class:invalid={fieldErr.project_tabs}>
                        {#each PROJECT_TAB_OPTIONS as t (t.key)}
                            <label class="project-item">
                                <input type="checkbox" checked={(form.project_tabs ?? []).includes(t.key)} onchange={() => toggleTab(t.key)} />
                                <span>{t.label}</span>
                            </label>
                        {/each}
                    </div>
                    <p class="project-hint">Tabs this customer can see on each boiler. Staff and developer accounts always see both.</p>
                    {#if fieldErr.project_tabs}<span class="field-err">{fieldErr.project_tabs}</span>{/if}
                </div>
            {/if}
            <div class="project-field">
                <span class="pf-label">Accessible Page(s) <span class="required">*</span></span>
                <div class="project-picker page-picker" class:invalid={fieldErr.pages}>
                    {#each PAGE_OPTIONS as pg (pg.key)}
                        {@const allowed = allowedPages.has(pg.key)}
                        <label
                            class="project-item"
                            class:disabled={!allowed}
                            title={allowed ? undefined : 'Only for staff and developer accounts'}>
                            <input
                                type="checkbox"
                                checked={allowed && (form.pages ?? []).includes(pg.key)}
                                disabled={!allowed}
                                onchange={() => togglePage(pg.key)} />
                            <span>{pg.label}</span>
                        </label>
                    {/each}
                </div>
                <p class="project-hint">
                    {#if isCustomerRole(formRole)}
                        {STAFF_ONLY_PAGES.map((k) => PAGE_OPTIONS.find((p) => p.key === k)?.label).join(', ')} are only for staff and developer accounts.
                    {:else}
                        Unticked pages are hidden from the menu and cannot be accessed.
                    {/if}
                </p>
                {#if fieldErr.pages}<span class="field-err">{fieldErr.pages}</span>{/if}
            </div>
            {#if editing === 'new'}
                <label class="invite-check">
                    <input type="checkbox" bind:checked={form.send_invite} />
                    <span>Send user invitation e-mail automatically</span>
                </label>
            {/if}
            {#if canResend && needTempPassword}
                <label class="full">New Temporary Password <span class="required">*</span>
                    <input type="text" bind:value={newTempPassword} autocomplete="off" />
                </label>
            {/if}
            {#if err}<p class="adm-err">{err}</p>{/if}
            <div class="adm-form-actions">
                {#if canResend}
                    <button class="btn-ghost" style="margin-right: auto;" onclick={resendInvitation} disabled={busy || resending}>
                        {resending ? 'Sending...' : needTempPassword ? 'Set Password & Resend' : 'Resend Invitation E-mail'}
                    </button>
                {/if}
                <button class="btn-ghost" onclick={cancel} disabled={busy || resending}>Cancel</button>
                <button class="btn-primary" onclick={save} disabled={busy || resending}>{busy ? 'Saving...' : 'Save'}</button>
            </div>
        </div>
    </Modal>
{/if}

{#if deleting}
    <Modal title="Delete User" onclose={() => (deleting = null)}>
        <div class="modal-confirm">
            <p>Are you sure you want to delete user <strong>{deleting.full_name ?? deleting.email}</strong>?</p>
            {#if err}<p class="adm-err">{err}</p>{/if}
            <div class="modal-actions">
                <button class="btn-ghost" onclick={() => (deleting = null)} disabled={busy}>Cancel</button>
                <button class="btn-danger" onclick={confirmDelete} disabled={busy}>{busy ? 'Deleting...' : 'Delete'}</button>
            </div>
        </div>
    </Modal>
{/if}

{#if bulkDeleting}
    <BulkDeleteModal
        title="Delete Selected Users"
        noun="user"
        labels={selectedItems.map((x: any) => x.full_name ?? x.email)}
        {busy}
        {err}
        onconfirm={confirmBulkDelete}
        onclose={() => (bulkDeleting = false)}
    />
{/if}

<style>
    .adm-link:disabled {
        opacity: 0.45;
        cursor: not-allowed;
    }

    .adm-link:disabled:hover {
        background: none;
    }

    .searchbar {
        width: 280px;
        position: relative;
        padding: 0;
        border-radius: 10px;
    }

    .searchbar:focus-within {
        border-color: var(--bme-dark-blue);
    }

    .searchbar input {
        width: 100%;
        padding: 11px 14px 11px 36px;
        border: none;
        background: transparent;
    }

    .searchbar input::-webkit-search-cancel-button {
        display: none;
    }

    .search-ic {
        position: absolute;
        left: 12px;
        top: 50%;
        transform: translateY(-50%);
        color: var(--bme-muted);
        display: inline-flex;
        pointer-events: none;
    }

    .adm-bar .btn-primary {
        display: inline-flex;
        align-items: center;
        gap: 8px;
    }

    .project-actions {
        padding: 0 18px 18px;
    }

    .project-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .pf-label {
        font-weight: 600;
        font-size: 13px;
        color: var(--bme-ink);
        margin-bottom: 5px;
    }

    .project-picker.invalid {
        border-color: var(--bme-red);
    }

    .project-picker {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 2px;
        overflow-y: auto;
        border: 1px solid var(--bme-border);
        border-radius: 8px;
        padding: 8px 10px;
        background: var(--bme-surface, #ffffff);
    }

    .project-item {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 8px;
        padding: 5px 4px;
        font-size: 13.5px;
        cursor: pointer;
    }

    .project-item input {
        width: auto;
        margin: 0;
        cursor: pointer;
    }

    .project-actions > .project-field + .project-field {
        margin-top: 14px;
    }

    .page-picker {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        column-gap: 10px;
    }

    .project-item.disabled {
        opacity: 0.45;
        cursor: not-allowed;
    }

    .project-item.disabled input {
        cursor: not-allowed;
    }

    .invite-check {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 16px 0 20px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
    }

    .invite-check input {
        margin: 0;
        width: 16px;
        height: 16px;
        flex: none;
    }

    .project-hint {
        margin: 5px 0;
        font-size: 12.5px;
        color: var(--bme-muted);
    }

    @media (max-width: 640px) {
        .adm-bar {
            display: flex;
        }

        .searchbar {
            width: 100%;
        }

        .btn-primary {
            margin-left: auto;
        }

        .page-picker {
            grid-template-columns: repeat(2, minmax(0, 1fr));
        }
    }
</style>
<script lang="ts">
    import type { StaffOption } from "$lib/queue-scope";

    let {
        value = null,
        staff = [],
        meId = null,
        currentName = null,
        readonly = false,
        busy = false,
        onassign
    }: {
        value?: string | null;
        staff?: StaffOption[];
        meId?: string | null;
        currentName?: string | null;
        readonly?: boolean;
        busy?: boolean;
        onassign: (id: string | null) => void | Promise<void>;
    } = $props();

    let known = $derived(!value || staff.some((s) => s.id === value));
    let showName = $derived(
        value ? (staff.find((s) => s.id === value)?.name ?? currentName ?? 'Former staff') : null
    );

    async function change(e: Event) {
        const el = e.currentTarget as HTMLSelectElement;
        await onassign(el.value || null);
        el.value = value ?? '';
    }
</script>

<div class="assign">
    <span class="assign-label">Assigned to</span>
    {#if readonly}
        <span class="assign-chip" class:none={!value}>
            {value ? (value === meId ? `${showName} (you)` : showName) : 'Unassigned'}
        </span>
    {:else}
        <select value={value ?? ''} onchange={change} disabled={busy} aria-label="Assigned to">
            <option value="">Unassigned</option>
            {#if !known}<option value={value}>{showName}</option>{/if}
            {#each staff as s (s.id)}
                <option value={s.id}>{s.id === meId ? `${s.name} (you)` : s.name}</option>
            {/each}
        </select>
        {#if meId && value !== meId}
            <button type="button" class="assign-me" disabled={busy} onclick={() => onassign(meId)}>Assign to me</button>
        {/if}
        {#if value}
            <button type="button" class="assign-clear" disabled={busy} onclick={() => onassign(null)}>Unassign</button>
        {/if}
    {/if}
</div>

<style>
    .assign {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px 10px;
        min-height: 36px;
        margin-top: 12px;
    }

    .assign-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--bme-muted);
    }

    .assign select {
        width: auto;
        min-width: 200px;
        max-width: 100%;
        margin: 0;
        padding: 7px 10px;
        font-size: 13.5px;
    }

    .assign-chip {
        display: inline-block;
        padding: 3px 12px;
        border-radius: 999px;
        background: #e7f0f8;
        color: #004b8d;
        font-size: 13px;
        font-weight: 600;
    }

    .assign-chip.none {
        background: transparent;
        border: 1px solid var(--bme-border);
        color: var(--bme-muted);
        font-weight: 500;
    }

    :global(:root[data-theme='dark']) .assign-chip:not(.none) {
        background: #1d3a57;
        color: #cde8fb;
    }

    .assign-me,
    .assign-clear {
        padding: 6px 12px;
        border-radius: 6px;
        border: 1px solid var(--bme-border);
        background: transparent;
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        color: var(--bme-dark-blue);
        cursor: pointer;
    }

    .assign-clear {
        color: var(--bme-muted);
        font-weight: 500;
    }

    .assign-me:hover:not(:disabled),
    .assign-clear:hover:not(:disabled) {
        background: var(--bme-surface-2, rgba(0, 0, 0, 0.04));
    }

    :global(:root[data-theme='dark']) .assign-me {
        color: var(--bme-light-blue);
    }

    .assign-me:disabled,
    .assign-clear:disabled,
    .assign select:disabled {
        opacity: 0.6;
        cursor: default;
    }

    @media (max-width: 768px) {
        .assign-label {
            flex: 1 1 100%;
        }

        .assign select {
            flex: 1 1 150px;
            min-width: 0;
        }

        .assign-me,
        .assign-clear {
            min-height: 44px;
        }
    }
</style>
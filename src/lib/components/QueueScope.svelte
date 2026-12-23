<script lang="ts">
    import type { Scope } from "$lib/queue-scope";

    let {
        scope = $bindable<Scope>('all'),
        counts
    }: { scope?: Scope; counts: { all: number; mine: number; unassigned: number } } = $props();

    const OPTIONS: { value: Scope; label: string; key: 'all' | 'mine' | 'unassigned' }[] = [
        { value: 'all', label: 'All', key: 'all' },
        { value: 'mine', label: 'My queue', key: 'mine' },
        { value: 'unassigned', label: 'Unassigned', key: 'unassigned' }
    ];
</script>

<div class="scope" role="group" aria-label="Show">
    <span class="scope-label">Show</span>
    {#each OPTIONS as o (o.value)}
        <button type="button" class="pill" class:active={scope === o.value} aria-pressed={scope === o.value} onclick={() => (scope = o.value)}>
            {o.label} ({counts[o.key]})
        </button>
    {/each}
</div>

<style>
    .scope {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin: 4px 0 14px;
    }

    .scope-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--bme-muted);
        margin-right: 2px;
    }

    .pill {
        height: 30px;
        padding: 0 14px;
        border-radius: 999px;
        border: 1px solid var(--bme-border);
        background: transparent;
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        color: var(--bme-ink);
        cursor: pointer;
    }

    .pill:hover:not(.active) {
        background: var(--bme-surface-2, rgba(0, 0, 0, 0.04));
    }

    .pill.active {
        background: var(--bme-dark-blue);
        border-color: var(--bme-dark-blue);
        color: #ffffff;
    }

    :global(:root[data-theme='dark']) .pill.active {
        background: var(--bme-light-blue);
        border-color: var(--bme-light-blue);
        color: #0b1620;
    }

    @media (max-width: 768px) {
        .scope {
            flex-wrap: nowrap;
            gap: 6px;
            overflow-x: auto;
        }

        .scope-label {
            display: none;
        }

        .pill {
            flex: 1 0 auto;
            height: 40px;
            padding: 0 10px;
        }
    }
</style>
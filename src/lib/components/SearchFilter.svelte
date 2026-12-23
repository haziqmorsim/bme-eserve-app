<script lang="ts">
    import { Search, SlidersHorizontal } from "@lucide/svelte";
    import { emptyFilters, isActive, type Filters } from "$lib/filters";

    let {
        filters = $bindable(),
        showStatus = true, 
        showRegion = true, 
        placeholder = "Search by reference..."
    }: {
        filters: Filters;
        regions?: { id?: string; name: string; }[];
        showStatus?: boolean;
        showRegion?: boolean;
        placeholder?: string;
    } = $props();

    let active = $derived(isActive(filters));

    // On phones the date and status fields are tucked behind a button to save space.
    let expanded = $state(false);
    let extraCount = $derived(
        (showStatus && filters.status !== 'all' ? 1 : 0) + (filters.from ? 1 : 0) + (filters.to ? 1 : 0)
    );

    function clear() {
        filters = emptyFilters();
    }
</script>

<div class="filters card" class:expanded>
    <div class="search">
        <span class="search-ic"><Search size={16} /></span>
        <input type="search" {placeholder} bind:value={filters.q} enterkeyhint="search" />
    </div>

    <button
        type="button"
        class="toggle"
        class:on={extraCount > 0}
        onclick={() => (expanded = !expanded)}
        aria-expanded={expanded}
        aria-label={extraCount > 0 ? `Filters, ${extraCount} applied` : 'Filters'}>
        <SlidersHorizontal size={18} />
        {#if extraCount > 0}<span class="toggle-count">{extraCount}</span>{/if}
    </button>

    {#if showStatus}
        <label class="f">
            <span>Status</span>
            <select bind:value={filters.status}>
                <option value="all">All</option>
                <option value="open">Open</option>
                <option value="closed">Closed</option>
            </select>
        </label>
    {/if}

    <label class="f">
        <span>From</span>
        <input type="date" bind:value={filters.from} max={filters.to || undefined} />
    </label>

    <label class="f">
        <span>To</span>
        <input type="date" bind:value={filters.to} min={filters.from || undefined} />
    </label>

    {#if active}
        <button class="clear" onclick={clear} aria-label="Clear filters">
            Reset filters
        </button>
    {/if}
</div>

<style>
    .filters {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 12px;
        padding: 14px 16px;
        margin-bottom: 18px;
    }
 
    .search {
        position: relative;
        flex: 1 1 220px;
        min-width: 180px;
    }
 
    .search-ic {
        position: absolute;
        left: 10px;
        top: 50%;
        transform: translateY(-50%);
        color: var(--bme-muted);
        display: inline-flex;
        pointer-events: none;
    }
 
    .search input {
        width: 100%;
        padding-left: 32px;
    }
 
    .f {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }
 
    .f span {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.02em;
        color: var(--bme-muted);
        font-weight: 600;
    }
 
    .f select,
    .f input {
        padding: 8px 10px;
    }
 
    .clear {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 38px;
        padding: 0 14px;
        border: 1px solid var(--bme-border);
        border-radius: 8px;
        background: var(--bme-surface);
        color: var(--bme-red);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
    }
 
    .clear:hover { 
        border-color: var(--bme-red); 
    }
 
    .toggle {
        display: none;
    }

    @media (max-width: 768px) {
        .filters {
            gap: 10px;
            padding: 10px;
            margin-bottom: 12px;
        }

        /* The search box leaves just enough room for the filter button beside it. */
        .search {
            flex: 1 1 calc(100% - 54px);
            min-width: 0;
        }

        .toggle {
            display: flex;
            flex: 0 0 44px;
            align-items: center;
            justify-content: center;
            gap: 2px;
            height: 44px;
            padding: 0;
            border: 1px solid var(--bme-border);
            border-radius: 8px;
            background: var(--bme-surface);
            color: var(--bme-dark-blue);
        }

        :global(:root[data-theme='dark']) .toggle {
            color: #ffffff;
        }

        .toggle.on,
        .filters.expanded .toggle {
            border-color: var(--bme-dark-blue);
            background: var(--bme-dark-blue);
            color: #ffffff;
        }

        .toggle-count {
            font-size: 12px;
            font-weight: 700;
        }

        .f {
            display: none;
            min-width: 0;
        }

        /* "From" and "To" share a line. */
        .filters.expanded .f {
            display: flex;
            flex: 1 1 calc(50% - 5px);
        }

        .f select,
        .f input {
            width: 100%;
            min-width: 0;
        }

        .clear {
            flex: 1 1 100%;
            justify-content: center;
            height: 40px;
        }
    }
</style>
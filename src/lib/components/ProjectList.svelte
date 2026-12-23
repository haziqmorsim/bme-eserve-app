<script lang="ts">
    import type { Boiler, Project, BoilerProject } from "$lib/types";
    import { logActivity } from "$lib/activity";
    import { grateFor } from "$lib/boiler-design";
    import { ChevronDown, ArrowLeftFromLine, ArrowRightFromLine } from "@lucide/svelte";

    let {
        boilers, 
        projects = [],
        boilerProjects = [],
        activeBoilerId, 
        activeProjectId = null, 
        customerNoBoilers = false, 
        supabase = null, 
        profile = null,
        collapsed = $bindable(false)
    }: {
        boilers: Boiler[];
        projects?: Project[];
        boilerProjects?: BoilerProject[];
        activeBoilerId: string | null;
        activeProjectId?: string | null;
        customerNoBoilers?: boolean;
        supabase?: any;
        profile?: any;
        collapsed?: boolean;
    } = $props();

    let search = $state('');

    let listOpen = $state(false);

    let searchLogged = false;
    let searchTimer: ReturnType<typeof setTimeout> | undefined;

    function onSearchInput() {
        clearTimeout(searchTimer);
        if (search.trim()) listOpen = true;
        if (!search.trim()) {
            searchLogged = false;
            return;
        }
        if (searchLogged) return;
        searchTimer = setTimeout(() => {
            searchLogged = true;
            logActivity(
                supabase, 
                profile ? { id: profile.id, role: profile.role } : null, 
                { event_type: 'boiler_search', path: '/app', meta: { trigger: 'boiler_search'}}
            );
        }, 700);
    }

    function normalise(v: string | null | undefined): string {
        return (v ?? '').toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    }

    let query = $derived(search.trim().toLowerCase());
    let typeQuery = $derived(normalise(search));

    function grateLabel(b: Boiler): string {
        return grateFor(b.code, b.name).label;
    }

    type BoilerGroup = { id: string; projectNo: string; projectName: string | null; boilers: Boiler[] };

    let projectIdsByBoiler = $derived.by(() => {
        const m: Record<string, string[]> = {};
        for (const bp of boilerProjects as BoilerProject[]) (m[bp.boiler_id] ??= []).push(bp.project_id);
        return m;
    });

    let allGroups = $derived.by(() => {
        const byId = new Map<string, BoilerGroup>();

        for (const b of boilers as Boiler[]) {
            const pids = projectIdsByBoiler[b.id] ?? [];
            for (const pid of pids) {
                const proj = (projects as Project[]).find((p) => p.id === pid);
                if (!proj) continue;
                if (!byId.has(pid)) {
                    byId.set(pid, { id: pid, projectNo: proj.project_no, projectName: proj.name, boilers: [] });
                }
                byId.get(pid)!.boilers.push(b);
            }
        }

        const list = [...byId.values()];
        list.sort((a, b) => a.projectNo.localeCompare(b.projectNo));
        return list;
    });

    let groups = $derived.by(() => {
        if (!query) return allGroups;
        const result: BoilerGroup[] = [];
        for (const g of allGroups) {
            if (g.projectNo.toLowerCase().includes(query) || (g.projectName ?? '').toLowerCase().includes(query)) {
                result.push(g);
                continue;
            }
            const matching = g.boilers.filter((b) => normalise(grateLabel(b)).includes(typeQuery));
            if (matching.length) result.push({ ...g, boilers: matching });
        }
        return result;
    });

    let totalMatches = $derived(groups.reduce((n, g) => n + g.boilers.length, 0));

    let resolvedActiveProjectId = $derived.by(() => {
        if (!activeBoilerId) return null;
        if (activeProjectId && groups.some((g) => g.id === activeProjectId && g.boilers.some((b) => b.id === activeBoilerId))) {
            return activeProjectId;
        }
        const first = groups.find((g) => g.boilers.some((b) => b.id === activeBoilerId));
        return first ? first.id : null;
    });

    let openProjects = $state<Set<string>>(new Set());

    function toggleProject(id: string) {
        const next = new Set(openProjects);
        if (next.has(id)) next.delete(id); else next.add(id);
        openProjects = next;
    }

    function isOpen(id: string) {
        if (query !== '' || openProjects.has(id)) return true;
        return id === resolvedActiveProjectId;
    }
</script>

<aside class="card sidebar" class:collapsed>
    {#if customerNoBoilers}
        <p class="no-boilers">No boilers assigned yet.</p>
    {:else}
        <button
            type="button"
            class="expand-all"
            onclick={() => (listOpen = !listOpen)}
            aria-expanded={listOpen}
        >
            <span>{listOpen ? 'Collapse All' : 'Expand All'}</span>
            <span class="chev" class:rot={listOpen}><ChevronDown size={16} /></span>
        </button>

        <div class="search-row">
            <input
                type="search" 
                class="boiler-search" 
                placeholder="Search projects or boiler types..." 
                aria-label="Search projects or boiler types"
                bind:value={search} 
                oninput={onSearchInput}
            />
            <button
                type="button"
                class="collapse-btn"
                onclick={() => (collapsed = !collapsed)}
                aria-expanded={!collapsed}
                aria-label={collapsed ? 'Expand project list' : 'Collapse project list'}
                title={collapsed ? 'Expand project list' : 'Collapse project list'}
            >
                {#if collapsed}<ArrowRightFromLine size={22} />{:else}<ArrowLeftFromLine size={22} />{/if}
            </button>
        </div>

        <div class="list-wrap" class:collapsed={!listOpen}>
        {#if totalMatches === 0}
            <p class="no-results">No projects found.</p>
        {:else}
            <div class="project-groups">
                {#each groups as g (g.id)}
                    {#if g.boilers.length === 1}
                        {@const only = g.boilers[0]}
                        {@const current = only.id === activeBoilerId && g.id === resolvedActiveProjectId}
                        <div class="proj-group" class:current>
                            <a
                                class="proj-head proj-link"
                                href={`/app?boiler=${only.id}&project=${g.id}`}
                                onclick={() => (listOpen = false)}
                                aria-current={current ? 'page' : undefined}
                            >
                                <span class="proj-title">
                                    <strong>{g.projectNo}</strong>
                                    {#if g.projectName}<span class="proj-sub">{g.projectName}</span>{/if}
                                </span>
                            </a>
                        </div>
                    {:else}
                    <div class="proj-group" class:open={isOpen(g.id)}>
                        <button
                            type="button"
                            class="proj-head"
                            onclick={() => toggleProject(g.id)}
                            aria-expanded={isOpen(g.id)}
                        >
                            <span class="proj-title">
                                <strong>{g.projectNo}</strong>
                                {#if g.projectName}<span class="proj-sub">{g.projectName}</span>{/if}
                            </span>
                            <span class="proj-count">{g.boilers.length}</span>
                            <span class="chev" class:rot={isOpen(g.id)}><ChevronDown size={15} /></span>
                        </button>
                        {#if isOpen(g.id)}
                            <ul class="boilers">
                                {#each g.boilers as boiler (boiler.id)}
                                    <li>
                                        <a href={`/app?boiler=${boiler.id}&project=${g.id}`} onclick={() => (listOpen = false)} class:active={boiler.id === activeBoilerId && g.id === resolvedActiveProjectId}>
                                            <strong>{boiler.code}</strong>
                                            {#if boiler.name}<span>{boiler.name}</span>{/if}
                                        </a>
                                    </li>
                                {/each}
                            </ul>
                        {/if}
                    </div>
                    {/if}
                {/each}
            </div>
        {/if}
        </div>
    {/if}
</aside>

<style>
    .search-row {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 14px;
    }

    .boiler-search {
        flex: 1;
        min-width: 0;
        margin: 0;
    }

    .collapse-btn {
        display: none;
        flex: 0 0 auto;
        width: 40px;
        height: 40px;
        align-items: center;
        justify-content: center;
        padding: 0;
        border: 1px solid var(--bme-border);
        border-radius: 8px;
        background: var(--bme-surface);
        color: var(--bme-dark-blue);
        cursor: pointer;
    }

    .collapse-btn:hover {
        background: var(--bme-hover);
        border-color: var(--bme-dark-blue);
    }

    .collapse-btn:focus-visible {
        outline: 2px solid var(--bme-dark-blue);
        outline-offset: 2px;
    }

    @media (min-width: 861px) {
        .collapse-btn {
            display: inline-flex;
        }

        .sidebar.collapsed {
            padding: 16px 8px;
        }

        .sidebar.collapsed .search-row {
            margin-bottom: 0;
            justify-content: center;
        }

        .sidebar.collapsed .boiler-search,
        .sidebar.collapsed .list-wrap {
            display: none;
        }
    }

    .no-boilers {
        color: var(--bme-muted);
        font-size: 13px;
        text-align: center;
    }

    .no-results {
        color: var(--bme-muted);
        font-size: 13px;
        padding: 8px 4px;
        margin: 0;
    }

    .sidebar {
        padding: 16px;
        height: 100%;
    }

    .project-groups {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .proj-group {
        border: 1px solid var(--bme-border);
        border-radius: 8px;
        overflow: hidden;
        transition: border-color 140ms ease;
    }

    .proj-head {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 9px 10px;
        background: none;
        border: none;
        font-family: inherit;
        color: var(--bme-ink);
        text-align: left;
        cursor: pointer;
    }

    .proj-head:hover {
        background: var(--bme-hover);
    }

    a.proj-head {
        box-sizing: border-box;
        text-decoration: none;
    }

    .proj-group.current {
        border-color: var(--bme-darker-blue);
    }

    .proj-group.current .proj-head {
        background: var(--bme-darker-blue);
        color: #ffffff;
    }

    .proj-group.current .proj-sub {
        color: #eaeff3;
    }

    .proj-title {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
    }

    .proj-title strong {
        font-size: 15px;
        font-weight: bold;
    }

    .proj-sub {
        font-size: 12px;
        color: var(--bme-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .proj-count {
        flex: 0 0 auto;
        font-size: 11.5px;
        font-weight: 700;
        color: var(--bme-muted);
        background: var(--bme-hover);
        border-radius: 999px;
        padding: 2px 8px;
    }

    .chev {
        flex: 0 0 auto;
        display: inline-flex;
        color: var(--bme-muted);
        transition: transform 140ms ease;
    }

    .chev.rot {
        transform: rotate(180deg);
        color: var(--bme-dark-blue);
    }

    .boilers {
        list-style: none;
        margin: 0;
        padding: 2px 6px 6px;
    }

    .boilers li {
        margin: 5px 0;
    }

    .boilers li a {
        display: flex;
        flex-direction: column;
        font-size: 13px;
        gap: 1px;
        padding: 9px 12px;
        border-radius: 8px;
        border: 1px solid var(--bme-bg);
        color: var(--bme-ink);
    }

    :root[data-theme='dark'] .boilers li a {
        border: 1px solid var(--bme-border);
    }

    .boilers li a:hover {
        background: var(--bme-hover);
    }

    .boilers li a.active {
        background: var(--bme-darker-blue);
        color: #ffffff;
    }

    .boilers li a.active span {
        color: #eaeff3;
    }

    .boilers li a span {
        font-size: 11px;
        color: var(--bme-muted);
    }

    .expand-all {
        display: none;
    }

    @media (max-width: 860px) {
        .sidebar {
            height: fit-content;
        }

        .expand-all {
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 10px;
            padding: 10px 12px;
            border: 1px solid var(--bme-dark-blue);
            border-radius: 8px;
            background: none;
            font: inherit;
            font-size: 14px;
            font-weight: 700;
            color: var(--bme-dark-blue);
            cursor: pointer;
        }

        .expand-all:hover {
            background: var(--bme-hover);
        }

        .list-wrap.collapsed {
            display: none;
        }
    }

    @media (max-width: 768px) {
        .sidebar {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 44px;
            column-gap: 8px;
            padding: 10px;
        }

        .search-row {
            grid-area: 1 / 1;
            margin: 0;
        }

        .expand-all {
            grid-area: 1 / 2;
            justify-content: center;
            width: 44px;
            height: 44px;
            margin: 0;
            padding: 0;
        }

        .expand-all > span:first-child {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }

        .list-wrap,
        .no-boilers {
            grid-column: 1 / -1;
        }

        .list-wrap:not(.collapsed) {
            margin-top: 10px;
            max-height: 50dvh;
            overflow-y: auto;
        }
    }
</style>
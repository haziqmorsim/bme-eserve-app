<script lang="ts">
    import { page } from "$app/stores";
    import { quoteItems } from "$lib/stores/quote";
    import {
        Menu,
        X,
        UserRound,
        House,
        ShoppingCart,
        History,
        ClipboardList,
        MessageSquare,
        ChartColumn,
        FileText,
        Settings,
        LogOut,
        Headset
    } from "@lucide/svelte";
    import { fly, fade } from "svelte/transition";
    import { chatOpen } from "$lib/stores/chat";
    import NotificationBell from "$lib/components/NotificationBell.svelte";
    import ThemeToggle from "$lib/components/ThemeToggle.svelte";
    import { userPages, isStaffRole, PAGE_OPTIONS, type PageKey } from "$lib/roles";
    import { addToast } from "$lib/stores/toast";
    import { liveNotifications } from "$lib/stores/notification-feed";
    import { openNotification } from "$lib/notification-links";

    let { profile, pendingCount = 0, enquiryCount = 0, notifications = [], supabase, chatEnabled = false } = $props();
    let count = $derived($quoteItems.reduce((n, i) => n + i.quantity, 0));

    let open = $state(false);
    const close = () => (open = false);

    async function endChatThenLogout(e: SubmitEvent) {
        e.preventDefault();
        const form = e.currentTarget as HTMLFormElement;
        if (profile?.id && supabase) {
            try {
                await supabase
                    .from('chat_sessions')
                    .update({ ended_at: new Date().toISOString(), end_reason: 'signout' })
                    .eq('user_id', profile.id)
                    .is('ended_at', null);
            } catch (err) {
                console.error('Could not close chat session on sign out:', err);
            }
        }
        form.submit();
    }

    $effect(() => {
        const uid: string | undefined = profile?.id;
        const client = supabase;
        if (!uid || !client?.channel) return;

        const seen = new Set<string>();
        const channel = client
            .channel(`notifications:${uid}`)
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` },
                (payload: { new: any }) => {
                    const row = payload.new;
                    if (!row?.id || seen.has(row.id)) return;
                    seen.add(row.id);
                    liveNotifications.update((list) => (list.some((n) => n.id === row.id) ? list : [row, ...list].slice(0, 30)));

                    const body = String(row.body ?? '');
                    const short = body.length > 90 ? `${body.slice(0, 89)}…` : body;
                    addToast(short ? `${row.title}: ${short}` : String(row.title ?? 'New notification'), 'info', 8000, {
                        label: 'View',
                        run: () => void openNotification(client, row, profile?.role)
                    });
                }
            )
            .subscribe((status: string) => {
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                    console.warn('Live notifications are unavailable:', status);
                }
            });

        return () => {
            client.removeChannel(channel);
        };
    });

    let can = $derived(new Set(userPages(profile)));
    let canSettings = $derived(isStaffRole(profile?.role));

    const ICONS: Record<PageKey, typeof House> = {
        home: House,
        cart: ShoppingCart,
        history: History,
        profile: UserRound,
        requests: ClipboardList,
        enquiries: MessageSquare,
        analytics: ChartColumn,
        others: FileText
    };
    const STAFF_TABS: PageKey[] = ['home', 'requests', 'enquiries', 'history', 'cart', 'analytics', 'others'];
    const CUSTOMER_TABS: PageKey[] = ['home', 'cart', 'history', 'enquiries', 'others', 'analytics'];

    let tabKeys = $derived((canSettings ? STAFF_TABS : CUSTOMER_TABS).filter((k) => can.has(k)).slice(0, 4));
    let tabs = $derived(tabKeys.map((k) => PAGE_OPTIONS.find((p) => p.key === k)!));
    let morePages = $derived(PAGE_OPTIONS.filter((p) => p.key !== 'profile' && can.has(p.key) && !tabKeys.includes(p.key)));

    function badgeFor(key: PageKey): number {
        if (key === 'cart') return count;
        if (key === 'requests') return pendingCount;
        if (key === 'enquiries') return enquiryCount;
        return 0;
    }

    function isCurrent(href: string): boolean {
        const path = $page.url.pathname;
        return href === '/app' ? path === '/app' : path === href || path.startsWith(`${href}/`);
    }

    let moreHasBadge = $derived(morePages.some((p) => badgeFor(p.key) > 0));
    let moreActive = $derived(
        morePages.some((p) => isCurrent(p.href)) || isCurrent('/app/profile') || isCurrent('/app/settings')
    );

    $effect(() => {
        $page.url.pathname;
        open = false;
    });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && close()} />

<header class="header">
    <div class="row">
        <div>
            <a href="/app" class="brand">
                <span class="logo-tile">
                    <img src="/images/bme-logo.jpg" alt="BME e-Serve" />
                </span>
            </a>
        </div>
        <div class="pages">
            {#if can.has('home')}
                <a class="btn-ghost" class:active={$page.url.pathname === '/app'} href="/app">Home</a>
            {/if}
            {#if can.has('cart')}
                <a class="btn-ghost quote-btn" class:active={$page.url.pathname === '/app/quotes'} href="/app/quotes">Cart{#if count > 0}<span class="badge">{count}</span>{/if}</a>
            {/if}
            {#if can.has('history')}
                <a class="btn-ghost" class:active={$page.url.pathname.startsWith('/app/history')} href="/app/history">History</a>
            {/if}
            {#if can.has('requests')}
                <a class="btn-ghost badge-btn" class:active={$page.url.pathname.startsWith('/app/requests')} href="/app/requests">Requests{#if pendingCount > 0}<span class="badge">{pendingCount}</span>{/if}</a>
            {/if}
            {#if can.has('enquiries')}
                <a class="btn-ghost badge-btn" class:active={$page.url.pathname.startsWith('/app/enquiries')} href="/app/enquiries">Enquiries{#if enquiryCount > 0}<span class="badge">{enquiryCount}</span>{/if}</a>
            {/if}
            {#if can.has('analytics')}
                <a class="btn-ghost" class:active={$page.url.pathname.startsWith('/app/analytics')} href="/app/analytics">Analytics</a>
            {/if}
            {#if can.has('others')}
                <a class="btn-ghost" class:active={$page.url.pathname.startsWith('/app/others')} href="/app/others">Others</a>
            {/if}
        </div>
    </div>

    <nav>
        <div class="column">
            <div class="title-container">
                <span class="title">BME e-Serve App</span>
            </div>
            <div class="title-container">
                <p class="greeting">Hi, <span class="name">{profile?.full_name ?? 'there'}</span></p>
            </div>
            <div class="actions">
                <ThemeToggle />
                {#if can.has('profile')}
                    <a
                        href="/app/profile"
                        class="profile-icon"
                        class:active={$page.url.pathname.startsWith('/app/profile')}
                        aria-label="Profile"
                        title="Profile">
                        <UserRound size={20} />
                    </a>
                {/if}
                <NotificationBell {notifications} {supabase} role={profile?.role} />
                {#if canSettings}
                    <a class="btn-ghost" class:active={$page.url.pathname.startsWith('/app/settings')} href="/app/settings">Settings</a>
                {/if}
                <form action="/logout" method="POST" onsubmit={endChatThenLogout}>
                    <button type="submit" class="btn-ghost signout">Sign Out</button>
                </form>
            </div>
        </div>
    </nav>
</header>

<header class="topbar">
    <a href="/app" class="top-brand">
        <span class="top-logo"><img src="/images/bme-logo.jpg" alt="" /></span>
        <span class="top-title">BME e-Serve</span>
    </a>

    <div class="top-actions">
        {#if can.has('cart') && !tabKeys.includes('cart')}
            <a href="/app/quotes" class="top-btn" class:active={isCurrent('/app/quotes')} aria-label={count > 0 ? `Cart, ${count} items` : 'Cart'}>
                <ShoppingCart size={20} />
                {#if count > 0}<span class="badge top-badge">{count}</span>{/if}
            </a>
        {/if}
        {#if chatEnabled}
            <button type="button" class="top-btn" onclick={() => chatOpen.set(true)} aria-label="Open assistant">
                <Headset size={20} />
            </button>
        {/if}
        <NotificationBell {notifications} {supabase} role={profile?.role} />
    </div>
</header>

<nav class="bottom-nav" aria-label="Main">
    {#each tabs as t (t.key)}
        {@const Icon = ICONS[t.key]}
        <a href={t.href} class="tab" class:active={!open && isCurrent(t.href)} aria-current={isCurrent(t.href) ? 'page' : undefined} onclick={close}>
            <span class="tab-icon">
                <Icon size={22} />
                {#if badgeFor(t.key) > 0}<span class="badge tab-badge">{badgeFor(t.key)}</span>{/if}
            </span>
            <span class="tab-label">{t.label}</span>
        </a>
    {/each}
    <button type="button" class="tab" class:active={open || moreActive} onclick={() => (open = !open)} aria-expanded={open}>
        <span class="tab-icon">
            {#if open}<X size={22} />{:else}<Menu size={22} />{/if}
            {#if moreHasBadge && !open}<span class="tab-dot" aria-label="Pending items"></span>{/if}
        </span>
        <span class="tab-label">More</span>
    </button>
</nav>

{#if open}
    <button class="backdrop" aria-label="Close menu" onclick={close} transition:fade={{ duration: 150 }}></button>

    <div class="sheet" role="dialog" aria-modal="true" aria-label="More options" transition:fly={{ y: 40, duration: 200 }}>
        <div class="sheet-user">
            <span class="sheet-avatar"><UserRound size={20} /></span>
            <span class="sheet-name">{profile?.full_name ?? 'there'}</span>
        </div>

        <div class="sheet-links">
            {#each morePages as p (p.key)}
                {@const Icon = ICONS[p.key]}
                <a href={p.href} class="sheet-link" class:active={isCurrent(p.href)} onclick={close}>
                    <Icon size={20} />
                    <span>{p.label}</span>
                    {#if badgeFor(p.key) > 0}<span class="badge">{badgeFor(p.key)}</span>{/if}
                </a>
            {/each}
            {#if can.has('profile')}
                <a href="/app/profile" class="sheet-link" class:active={isCurrent('/app/profile')} onclick={close}>
                    <UserRound size={20} />
                    <span>Profile</span>
                </a>
            {/if}
            {#if canSettings}
                <a href="/app/settings" class="sheet-link" class:active={isCurrent('/app/settings')} onclick={close}>
                    <Settings size={20} />
                    <span>Settings</span>
                </a>
            {/if}
        </div>

        <div class="sheet-row">
            <span>Theme</span>
            <ThemeToggle variant="segmented" />
        </div>

        <form action="/logout" method="POST" onsubmit={endChatThenLogout}>
            <button type="submit" class="sheet-link signout">
                <LogOut size={20} />
                <span>Sign Out</span>
            </button>
        </form>
    </div>
{/if}

<style>
    .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        height: 150px;
        margin: 0 10px;
        padding: 0 24px;
        background: var(--bme-surface);
        border-bottom: 1px solid var(--bme-border);
        top: 0;
        z-index: 50;
    }

    .logo-tile {
        display: grid;
        place-items: center;
        flex-shrink: 0;
        width: 104px;
        height: 92px;
        overflow: hidden;
        border-radius: 11px;
        background: #ffffff;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22), inset 0 0 0 1px rgba(7, 59, 112, 0.08);
        transition: transform 0.25s var(--ease);
    }

    .brand img {
        height: 100px;
        display: block;
    }

    nav {
        display: flex;
        align-items: center;
        gap: 14px;
    }

    :root[data-theme='dark'] .title {
        color: var(--bme-light-blue);
    }

    :root[data-theme='dark'] .btn-ghost {
        color: #ffffff;
    }

    :root[data-theme='dark'] .profile-icon {
        color: #ffffff;
    }

    form {
        margin: 0;
    }

    .greeting {
        font-weight: 600;
        color: var(--bme-muted);
        margin-right: 6px;
        margin-bottom: 0;
    }

    .greeting :global(strong) {
        color: var(--bme-ink);
    }

    .name {
        font-weight: bold;
    }

    .column {
        display: flex;
        flex-direction: column;
    }

    .row {
        display: flex;
        flex-direction: row;
        gap: 20px;
        margin-top: 15px;
    }

    .actions {
        display: flex;
        justify-content: end;
        align-items: center;
        margin-top: 15px;
        gap: 15px;
    }

    .profile-icon {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        flex: 0 0 auto;
        border: 1px solid var(--bme-border);
        border-radius: 8px;
        background: var(--bme-surface);
        color: var(--bme-dark-blue);
    }

    .profile-icon:hover {
        border-color: var(--bme-dark-blue);
    }

    .profile-icon.active {
        background: var(--bme-dark-blue);
        color: #ffffff;
    }

    .pages {
        margin-top: auto;
        display: flex;
        gap: 15px;
    }

    .title-container {
        align-self: flex-end;
    }

    .title {
        font-size: 20px;
        font-weight: 600;
        color: var(--bme-dark-blue);
    }

    .quote-btn {
        position: relative;
        overflow: visible;
    }

    .quote-btn .badge {
        position: absolute;
        top: 0;
        right: 0;
        transform: translate(50%, -50%);
        pointer-events: none;
    }

    .badge-btn {
        position: relative;
        overflow: visible;
    }

    .badge-btn .badge {
        position: absolute;
        top: 0;
        right: 0;
        transform: translate(50%, -50%);
        pointer-events: none;
    }

    .pages .btn-ghost.active, .column .btn-ghost.active {
        background: var(--bme-dark-blue);
        color: #ffffff;
    }

    .btn-ghost {
        font-family: inherit;
        font-size: 14px;
        font-weight: 600;
    }

    .signout {
        height: 100%;
        font-size: 14px;
    }
    .topbar,
    .bottom-nav,
    .sheet,
    .backdrop {
        display: none;
    }

    @media (min-width: 769px) and (max-width: 1140px) {
        .header {
            display: grid;
            grid-template-columns: auto minmax(0, 1fr);
            align-items: center;
            gap: 14px 12px;
            height: auto;
            padding: 12px 16px;
        }

        .header .row {
            display: contents;
        }

        .header .row > div:first-child {
            grid-area: 1 / 1;
        }

        .header .pages {
            grid-area: 2 / 1 / auto / -1;
            flex-wrap: wrap;
            gap: 12px 14px;
            margin: 0;
        }

        .header nav {
            grid-area: 1 / 2;
            justify-content: flex-end;
            min-width: 0;
        }

        .header .column {
            flex-direction: row;
            flex-wrap: wrap;
            justify-content: flex-end;
            align-items: center;
            gap: 4px 14px;
        }

        .header .title-container {
            align-self: center;
        }

        .header .greeting {
            margin: 0;
        }

        .header .actions {
            margin: 0;
            gap: 10px;
        }

        .header .logo-tile {
            width: 76px;
            height: 60px;
        }

        .header .brand img {
            height: 66px;
        }
    }

    @media (max-width: 1024px) {
        .header {
            height: auto;
            margin: 0;
            padding: 14px 16px;
        }

        .brand img {
            height: 72px;
        }

        .title {
            font-size: 16px;
        }

        nav {
            gap: 10px;
        }
    }

    @media (max-width: 768px) {
        .header {
            display: none;
        }

        .topbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            position: sticky;
            top: 0;
            z-index: 60;
            height: var(--topbar-h);
            padding: env(safe-area-inset-top, 0px) 10px 0 12px;
            background: var(--bme-surface);
            border-bottom: 1px solid var(--bme-border);
        }

        /* Lift the bar above the tab bar while the notification panel is open. */
        .topbar:has(:global(.bell-backdrop)) {
            z-index: 75;
        }

        .top-brand {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            min-height: 44px;
        }

        .top-logo {
            display: grid;
            place-items: center;
            flex: 0 0 auto;
            width: 40px;
            height: 40px;
            overflow: hidden;
            border-radius: 9px;
            background: #ffffff;
            box-shadow: inset 0 0 0 1px rgba(7, 59, 112, 0.1);
        }

        .top-logo img {
            display: block;
            width: 100%;
            height: auto;
        }

        .top-title {
            overflow: hidden;
            font-size: 17px;
            font-weight: 700;
            color: var(--bme-dark-blue);
            white-space: nowrap;
            text-overflow: ellipsis;
        }

        :global(:root[data-theme='dark']) .top-title {
            color: var(--bme-light-blue);
        }

        .top-actions {
            display: flex;
            align-items: center;
            gap: 4px;
            flex: 0 0 auto;
        }

        .top-btn {
            position: relative;
            display: grid;
            place-items: center;
            width: 40px;
            height: 40px;
            padding: 0;
            border: none;
            border-radius: 8px;
            background: none;
            color: var(--bme-dark-blue);
        }

        :global(:root[data-theme='dark']) .top-btn {
            color: #ffffff;
        }

        .top-btn.active {
            background: var(--bme-hover);
        }

        .top-badge {
            position: absolute;
            top: 0;
            right: -2px;
            min-width: 17px;
            height: 17px;
            padding: 0 4px;
            font-size: 10.5px;
        }

        .bottom-nav {
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: minmax(0, 1fr);
            align-items: stretch;
            position: fixed;
            left: 0;
            right: 0;
            bottom: 0;
            z-index: 67;
            height: calc(60px + env(safe-area-inset-bottom, 0px));
            padding: 0 env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
            gap: 0;
            background: var(--bme-surface);
            border-top: 1px solid var(--bme-border);
        }

        /* A dialog owns the screen while it is open. */
        :global(:root:has(.modal-overlay)) .bottom-nav {
            display: none;
        }

        .tab {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 3px;
            min-width: 0;
            padding: 4px 2px;
            border: none;
            border-radius: 0;
            background: none;
            color: var(--bme-muted);
            font: inherit;
            font-size: 11px;
            font-weight: 600;
            -webkit-tap-highlight-color: transparent;
        }

        .tab.active {
            color: var(--bme-dark-blue);
        }

        :global(:root[data-theme='dark']) .tab.active {
            color: var(--bme-light-blue);
        }

        .tab-icon {
            position: relative;
            display: grid;
            place-items: center;
            width: 48px;
            height: 28px;
            border-radius: 999px;
        }

        .tab.active .tab-icon {
            background: var(--bme-hover);
        }

        .tab-label {
            max-width: 100%;
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
        }

        .tab-badge {
            position: absolute;
            top: -3px;
            right: 2px;
            min-width: 17px;
            height: 17px;
            padding: 0 4px;
            font-size: 10.5px;
        }

        .tab-dot {
            position: absolute;
            top: 2px;
            right: 10px;
            width: 9px;
            height: 9px;
            border-radius: 50%;
            background: var(--bme-red);
        }

        .backdrop {
            display: block;
            position: fixed;
            inset: 0;
            z-index: 65;
            border: none;
            border-radius: 0;
            background: rgba(15, 23, 42, 0.45);
        }

        .sheet {
            display: flex;
            flex-direction: column;
            gap: 12px;
            position: fixed;
            left: 0;
            right: 0;
            bottom: var(--nav-offset, 60px);
            z-index: 66;
            max-height: calc(100dvh - var(--nav-offset, 60px) - 24px);
            overflow-y: auto;
            overscroll-behavior: contain;
            padding: 16px;
            border-radius: 16px 16px 0 0;
            border-bottom: 1px solid var(--bme-border);
            background: var(--bme-surface);
            box-shadow: 0 -12px 32px rgba(0, 0, 0, 0.2);
        }

        .sheet-user {
            display: flex;
            align-items: center;
            gap: 10px;
            font-weight: 700;
        }

        .sheet-avatar {
            display: grid;
            place-items: center;
            flex: 0 0 auto;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            background: var(--bme-hover);
            color: var(--bme-dark-blue);
        }

        .sheet-name {
            min-width: 0;
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
        }

        .sheet-links {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
        }

        .sheet-link {
            display: flex;
            align-items: center;
            gap: 10px;
            min-height: 48px;
            padding: 10px 12px;
            border: 1px solid var(--bme-border);
            border-radius: 10px;
            background: none;
            color: var(--bme-dark-blue);
            font: inherit;
            font-size: 15px;
            font-weight: 600;
            text-align: left;
        }

        :global(:root[data-theme='dark']) .sheet-link {
            color: #ffffff;
        }

        .sheet-link.active {
            border-color: var(--bme-dark-blue);
            background: var(--bme-dark-blue);
            color: #ffffff;
        }

        .sheet-link .badge {
            margin-left: auto;
        }

        .sheet-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            font-weight: 600;
        }

        .sheet-link.signout {
            justify-content: center;
            width: 100%;
            color: var(--bme-red);
        }
    }
</style>
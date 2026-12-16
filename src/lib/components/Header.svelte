<script lang="ts">
    import { page } from "$app/stores";
    import { quoteItems } from "$lib/stores/quote";
    import { Menu, X, UserRound } from "@lucide/svelte";
    import NotificationBell from "$lib/components/NotificationBell.svelte";
    import ThemeToggle from "$lib/components/ThemeToggle.svelte";
    import { userPages, isStaffRole } from "$lib/roles";
    import { addToast } from "$lib/stores/toast";
    import { liveNotifications } from "$lib/stores/notification-feed";
    import { openNotification } from "$lib/notification-links";

    let { profile, pendingCount = 0, enquiryCount = 0, notifications = [], supabase } = $props();
    let count = $derived($quoteItems.reduce((n, i) => n + i.quantity, 0));

    let open = $state(false);
    const close = () => (open = false);

    let hasBadge = $derived(count > 0 || pendingCount > 0 || enquiryCount > 0);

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
</script>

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

<aside class="sidebar" class:open>
    <a href="/app" class="side-logo" onclick={close}>
        <img src="/images/bme-logo.jpg" alt="BME e-Serve" />
    </a>

    <button class="menu-btn" onclick={() => (open = !open)} aria-label="Toggle menu" aria-expanded={open}>
        {#if open}
            <X size={24} />
        {:else}
            <Menu size={24} />
            {#if hasBadge}<span class="menu-dot" aria-label="Pending items"></span>{/if}
        {/if}
    </button>

    <div class="side-body">
        <nav class="side-group top">
            <p class="side-greeting">Hi, <span class="name">{profile?.full_name ?? 'there'}</span></p>
            {#if can.has('home')}
                <a href="/app" class="side-link" class:active={$page.url.pathname === '/app'} onclick={close}>Home</a>
            {/if}
            {#if can.has('cart')}
                <a href="/app/quotes" class="side-link" class:active={$page.url.pathname === '/app/quotes'} onclick={close}>
                    <span>Cart</span>{#if count > 0}<span class="badge">{count}</span>{/if}
                </a>
            {/if}
            {#if can.has('history')}
                <a href="/app/history" class="side-link" class:active={$page.url.pathname.startsWith('/app/history')} onclick={close}>History</a>
            {/if}
            {#if can.has('requests')}
                <a href="/app/requests" class="side-link" class:active={$page.url.pathname.startsWith('/app/requests')} onclick={close}>
                    <span>Requests</span>{#if pendingCount > 0}<span class="badge">{pendingCount}</span>{/if}
                </a>
            {/if}
            {#if can.has('enquiries')}
                <a href="/app/enquiries" class="side-link" class:active={$page.url.pathname.startsWith('/app/enquiries')} onclick={close}><span>Enquiries</span>{#if enquiryCount > 0}<span class="badge">{enquiryCount}</span>{/if}</a>
            {/if}
            {#if can.has('analytics')}
                <a href="/app/analytics" class="side-link" class:active={$page.url.pathname.startsWith('/app/analytics')} onclick={close}>Analytics</a>
            {/if}
            {#if can.has('others')}
                <a href="/app/others" class="side-link" class:active={$page.url.pathname.startsWith('/app/others')} onclick={close}>Others</a>
            {/if}
        </nav>

        <nav class="side-group bottom">
            <div class="side-bell">
                <ThemeToggle variant="segmented" />
            </div>
            {#if can.has('profile')}
                <a href="/app/profile" class="side-link" class:active={$page.url.pathname.startsWith('/app/profile')} onclick={close}>Profile</a>
            {/if}
            <div class="side-bell">
                <NotificationBell {notifications} {supabase} label="Notifications" role={profile?.role} />
            </div>
            {#if canSettings}
                <a href="/app/settings" class="side-link" class:active={$page.url.pathname.startsWith('/app/settings')} onclick={close}>Settings</a>
            {/if}
            <form action="/logout" method="POST" onsubmit={endChatThenLogout}>
                <button type="submit" class="side-link signout">Sign Out</button>
            </form>
        </nav>
    </div>
</aside>

{#if open}
    <button class="backdrop" aria-label="Close menu" onclick={close}></button>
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
    .side-greeting {
        font-weight: 600;
        color: var(--bme-muted);
        margin: 0 0 8px 12px;
        align-self: start;
    }

    .side-bell { 
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 0 8px;
        margin-right: auto;
    }

    .sidebar { 
        display: none; 
    }

    .backdrop { 
        display: none; 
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
        .header { display: none; }

        .sidebar {
            display: flex;
            flex-direction: column;
            position: fixed;
            margin: 10px 0;
            top: 0;
            left: 0;
            height: 100dvh;
            width: 56px;
            background: var(--bme-surface);
            border-right: 1px solid var(--bme-border);
            z-index: 60;
            overflow: hidden;
            transition: width 0.3s ease;
        }

        .sidebar.open {
            width: 80%;
            box-shadow: 0 0 30px rgba(0, 0, 0, 0.18);
        }

        .menu-btn {
            position: relative;
            flex: 0 0 auto;
            width: 56px;
            height: 56px;
            display: grid;
            place-items: center;
            background: none;
            border: none;
            color: var(--bme-dark-blue);
            cursor: pointer;
        }

        .menu-dot {
            position: absolute;
            top: 12px;
            right: 12px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: var(--bme-red);
            border: 2px solid var(--bme-surface);
            pointer-events: none;
        }

        .side-logo {
            display: block;
            padding: 8px;
        }

        .side-logo img {
            display: block;
            width: 100%;
            height: auto;
        }

        .sidebar.open .side-logo {
            padding: 12px 12px 6px;
        }

        .sidebar.open .side-logo img {
            width: auto;
            height: 60px;
        }

        .side-body {
            display: none;
            flex-direction: column;
            flex: 1;
            min-height: 0;
            padding: 4px 12px 16px;
            overflow-y: auto;
        }

        .sidebar.open .side-body {
            display: flex;
        }

        .side-group {
            display: flex;
            flex-direction: column;
            gap: 6px;
        }

        .side-group.bottom {
            margin-top: auto;
            padding-top: 16px;
        }

        .side-link {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            padding: 11px 12px;
            border: none;
            border-radius: 8px;
            background: none;
            color: var(--bme-dark-blue);
            font: inherit;
            font-weight: 600;
            text-align: left;
            cursor: pointer;
        }

        .side-link:hover {
            background: var(--bme-bg);
        }

        .side-link.active {
            background: var(--bme-dark-blue);
            color: #ffffff;
        }

        .side-link .badge {
            margin-left: auto;
        }

        .side-body form {
            margin: 0;
            width: 100%;
            display: flex;
        }

        .side-link.signout {
            flex: 1;
            width: 100%;
            justify-content: flex-start;
            text-align: left;
        }

        .backdrop {
            display: block;
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.4);
            border: none;
            border-radius: 0;
            z-index: 55;
            cursor: pointer;
        }
    }
</style>
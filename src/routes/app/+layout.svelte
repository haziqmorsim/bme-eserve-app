<script lang="ts">
    import Header from "$lib/components/Header.svelte";
    import Footer from "$lib/components/Footer.svelte";
    import Toaster from "$lib/components/Toaster.svelte";
    import SessionTimeout from "$lib/components/SessionTimeout.svelte";
    import ActivityKeeper from "$lib/components/ActivityKeeper.svelte";
    import AppSkeleton from "$lib/components/AppSkeleton.svelte";
    import WhatsNewModal from "$lib/components/WhatsNewModal.svelte";
    import { navigating } from "$app/stores";
    import { afterNavigate } from "$app/navigation";
    import { page } from "$app/state";
    import { live } from "$lib/stores/live.svelte";
    import { untrack } from "svelte";
    import { logActivity } from "$lib/activity";
    import { identify, pageView, endPage, flush } from "$lib/tracking";
    import { quoteItems } from "$lib/stores/quote";
    import { toMap, bool } from "$lib/settings";
    import { isStaffRole } from "$lib/roles";

    let { data, children } = $props();
    let { supabase } = $derived(data);

    let whatsNewSnapshot = $state(untrack(() => data.whatsNew));

    $effect(() => {
        live.seed(data.fleetMetrics ?? [], data.fleetLatest ?? [], data.fleet ?? [], data.fleetBaselines ?? []);
    });

    // Live telemetry simulation disabled until IoT is live (also stops the
    // simulated attention-level notify_boiler_alert notifications below).
    // $effect(() => {
    //     live.start((e) => {
    //         const reading = `${Math.abs(e.value) >= 100 ? e.value.toFixed(0) : e.value.toFixed(1)} ${e.unit}`.trim();
    //         untrack(() => data.supabase)
    //             ?.rpc('notify_boiler_alert', {
    //                 p_boiler_code: e.boilerCode,
    //                 p_metric_label: e.metricLabel,
    //                 p_reading: reading,
    //                 p_section: e.sectionKey,
    //                 p_boiler_id: e.boilerId,
    //                 p_project_no: e.projectNo,
    //                 p_metric_key: e.metricKey
    //             })
    //             ?.then?.((res: { data: string | null; error: unknown }) => {
    //                 if (res?.error) {
    //                     console.error('notify_boiler_alert failed:', res.error);
    //                     return;
    //                 }
    //                 if (res?.data) invalidateAll();
    //             }, (err: unknown) => {
    //                 console.error('notify_boiler_alert request failed:', err);
    //             });
    //     });
    //     return () => live.stop();
    // });

    let settingsMap = $derived(toMap(data.settings));
    let maintenanceOn = $derived(bool(settingsMap, 'maintenance_mode', false));
    let isStaff = $derived(isStaffRole(data.profile?.role));

    identify(
        untrack(() => (data.profile ? { id: data.profile.id, role: data.profile.role } : null)),
        untrack(() => data.session?.access_token ?? null)
    );
    $effect(() => {
        identify(
            data.profile ? { id: data.profile.id, role: data.profile.role } : null,
            data.session?.access_token ?? null
        );
    });

    async function handleTimeout() {
        endPage();
        flush(true);
        if (data.profile?.id) {
            await logActivity(
                supabase,
                { id: data.profile.id, role: data.profile.role },
                { event_type: 'sign_out', path: null, meta: { reason: 'timeout' } }
            );
            try {
                await supabase
                    .from('chat_sessions')
                    .update({ ended_at: new Date().toISOString(), end_reason: 'timeout' })
                    .eq('user_id', data.profile.id)
                    .is('ended_at', null);
            } catch (e) {
                console.error('Could not close chat session on timeout:', e);
            }
        }
        await supabase.auth.signOut();
    }

    let cartSyncTimer: ReturnType<typeof setTimeout> | undefined;
    $effect(() => {
        const items = $quoteItems;
        const userId = data.profile?.id;
        clearTimeout(cartSyncTimer);
        if (!userId) return;
        cartSyncTimer = setTimeout(async () => {
            try {
                await supabase.from('cart_state').upsert({
                    user_id: userId, 
                    items, 
                    updated_at: new Date().toISOString()
                });
            } catch (e) {
                console.error('Could not sync cart state:', e);
            }
        }, 2000);
        return () => clearTimeout(cartSyncTimer);
    });

    let showSkeleton = $state(false);
    let skTimer: ReturnType<typeof setTimeout> | undefined;
    let dest = $derived($navigating?.to?.route?.id ?? '');
    let destTab = $derived($navigating?.to?.url?.searchParams?.get('tab') ?? '');
    let destHasBoiler = $derived($navigating?.to?.url?.searchParams?.has('boiler') ?? true);
    $effect(() => {
        const nav = $navigating;
        clearTimeout(skTimer);
        if (nav && nav.to?.route?.id?.startsWith('/app')) {
            skTimer = setTimeout(() => (showSkeleton = true), 150);
        } else {
            showSkeleton = false;
        }
        return () => clearTimeout(skTimer);
    });

    afterNavigate((nav) => {
        const url = nav.to?.url;
        const path = url?.pathname;
        if (!path || !path.startsWith('/app')) return;

        const meta: Record<string, string> = {};
        const tab = url?.searchParams.get('tab');
        if (tab) meta.tab = tab;
        if (path === '/app') {
            const boilerCode = (page.data as any)?.boiler?.code;
            if (url?.searchParams.has('boiler') && boilerCode) meta.boiler = String(boilerCode);
            else if (!url?.searchParams.has('boiler')) meta.view = 'boilers';
        }

        pageView(path, Object.keys(meta).length ? meta : null);
    });
</script>

<div class="shell">
    <Header profile={data.profile} pendingCount={data.pendingCount} enquiryCount={data.enquiryCount} notifications={data.notifications} supabase={data.supabase} chatEnabled={bool(settingsMap, 'chatbot_enabled', true)} />
    {#if maintenanceOn && isStaff}
        <div class="maint-bar">Maintenance mode is ON — customers cannot access the portal.</div>
    {/if}
    <main>
        {#if showSkeleton}
            <AppSkeleton route={dest} tab={destTab} hasBoiler={destHasBoiler} customer={(data.profile?.role ?? 'customer') === 'customer'} />
        {:else}
            {@render children()}
        {/if}
    </main>
    <Footer />
</div>

<Toaster />

<SessionTimeout onTimeout={handleTimeout} />
<ActivityKeeper />

<WhatsNewModal
    show={whatsNewSnapshot.show}
    version={whatsNewSnapshot.version}
    content={whatsNewSnapshot.content}
    supabase={data.supabase}
    profileId={data.profile?.id} />

<style>
    .maint-bar {
        background: var(--bme-orange, #b26a00);
        color: #ffffff;
        font-size: 13px;
        font-weight: 600;
        text-align: center;
        padding: 7px 12px;
    }

    .shell {
        display: flex;
        flex-direction: column;
        min-height: calc(100vh / var(--ui-zoom));
    }

    main {
        flex: 1;
        padding: 10px;
    }

    @media (max-width: 768px) {
        .shell {
            padding-bottom: var(--nav-offset, 0px);
        }

        main {
            padding: 12px;
        }
    }
</style>
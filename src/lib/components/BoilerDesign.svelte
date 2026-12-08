<script lang="ts">
    import type { GrateDef, ResolvedSection, SectionReadingRow } from "$lib/boiler-design";
    import { boilerImageSources, readingsFor } from "$lib/boiler-design";
    import { uiZoom } from "$lib/ui-scale";

    let {
        def, 
        sections, 
        mode = 'dashboard', 
        boilerCode = '', 
        activeKey = null, 
        readings = [], 
        imageUrl = null, 
        onselect
    }: {
        def: GrateDef;
        sections: ResolvedSection[];
        mode?: 'dashboard' | 'parts';
        boilerCode?: string;
        activeKey?: string | null;
        readings?: SectionReadingRow[];
        imageUrl?: string | null;
        onselect?: (key: string, componentIds: string[]) => void;
    } = $props();

    let open = $state<string | null>(null);
    let tip = $state<{ key: string; left: number; top: number; placement: 'above' | 'below'; arrowX: number } | null>(null);
    let tipVisible = $state(false);
    let tipEl = $state<HTMLDivElement>();

    const telemetry = $derived(readingsFor(boilerCode, sections, readings));

    const imageSources = $derived(boilerImageSources(def, imageUrl));
    let failed = $state<string[]>([]);
    const imageSrc = $derived(
        imageSources.find((u: string) => !failed.includes(u)) ?? imageSources[imageSources.length - 1]
    );

    function onImageError() {
        if (imageSrc && !failed.includes(imageSrc) && imageSrc !== imageSources[imageSources.length - 1]) {
            failed = [...failed, imageSrc];
        }
    }

    function clickable(s: ResolvedSection) {
        return mode === 'parts' && s.componentIds.length > 0;
    }

    function stateClass(key: string): string {
        return (telemetry[key]?.state ?? 'Normal').toLowerCase();
    }

    const TIP_MARGIN = 10;
    const TIP_GAP = 8;
    const TIP_EST_WIDTH = 210;
    const TIP_EST_HEIGHT = 140;
    const DOT_RADIUS = 9;

    type Anchor = { top: number; bottom: number; centerX: number };

    function computePlacement(anchor: Anchor, w: number, h: number) {
        const z = uiZoom();
        const vw = window.innerWidth / z;
        const vh = window.innerHeight / z;

        let left = anchor.centerX;
        left = Math.min(vw - TIP_MARGIN - w / 2, Math.max(TIP_MARGIN + w / 2, left));

        const spaceAbove = anchor.top;
        const spaceBelow = vh - anchor.bottom;
        const needed = h + TIP_GAP + TIP_MARGIN;

        let placement: 'above' | 'below';
        if (spaceAbove >= needed) placement = 'above';
        else if (spaceBelow >= needed) placement = 'below';
        else placement = spaceAbove >= spaceBelow ? 'above' : 'below';

        const top =
            placement === 'above'
                ? Math.max(TIP_MARGIN + h, anchor.top - TIP_GAP)
                : Math.min(vh - TIP_MARGIN - h, anchor.bottom + TIP_GAP);

        const arrowX = Math.min(w - 14, Math.max(14, anchor.centerX - (left - w / 2)));

        return { left, top, placement, arrowX };
    }

    let anchor: Anchor | null = null;

    function openTip(s: ResolvedSection, btn: HTMLElement) {
        open = s.key;
        tipVisible = false;
        const r = btn.getBoundingClientRect();

        const z = uiZoom();
        const cx = (r.left + r.width / 2) / z;
        const cy = (r.top + r.height / 2) / z;
        anchor = { top: cy - DOT_RADIUS, bottom: cy + DOT_RADIUS, centerX: cx };

        tip = { key: s.key, ...computePlacement(anchor, TIP_EST_WIDTH, TIP_EST_HEIGHT) };
    }

    function closeTip() {
        open = null;
        tip = null;
        tipVisible = false;
        anchor = null;
    }

    function handleClick(s: ResolvedSection, e: MouseEvent) {
        if (mode === 'parts') {
            if (s.componentIds.length) onselect?.(s.key, s.componentIds);
        } else if (open === s.key) {
            closeTip();
        } else {
            openTip(s, e.currentTarget as HTMLElement);
        }
    }

    function onHotEnter(s: ResolvedSection, e: PointerEvent) {
        if (e.pointerType === 'mouse') openTip(s, e.currentTarget as HTMLElement);
    }
    function onHotLeave(s: ResolvedSection, e: PointerEvent) {
        if (e.pointerType === 'mouse' && open === s.key) closeTip();
    }
    function onHotFocus(s: ResolvedSection, e: FocusEvent) {
        openTip(s, e.currentTarget as HTMLElement);
    }

    function onWindowClick(e: MouseEvent) {
        if (mode !== 'dashboard' || open === null) return;
        const target = e.target as HTMLElement;
        if (target.closest?.('.hot') || target.closest?.('.tip')) return;
        closeTip();
    }

    function onWindowScrollOrResize() {
        if (open !== null) closeTip();
    }

    $effect(() => {
        if (!tip || !tipEl || !anchor) return;
        const el = tipEl;
        const t = tip;
        const a = anchor;
        requestAnimationFrame(() => {
            if (open !== t.key) return;
            const r = el.getBoundingClientRect();
            const z = uiZoom();
            tip = { ...t, ...computePlacement(a, r.width / z, r.height / z) };
            tipVisible = true;
        });
    });
</script>

<svelte:window onclick={onWindowClick} onscroll={onWindowScrollOrResize} onresize={onWindowScrollOrResize} />

<div class="bd" class:wide={mode === 'parts'}>
    <div class="stage" class:parts={mode === 'parts'}>
        <img src={imageSrc} alt={`${def.label} boiler schematic`} draggable="false" onerror={onImageError} />

        {#each sections as s (s.key)}
            <button 
            type="button" 
            class="hot" 
            class:dim={mode === 'parts' && s.componentIds.length === 0} 
            class:active={mode === 'parts' && activeKey === s.key} 
            class:hovered={open === s.key} 
            class:can-click={clickable(s)} 
            data-state={stateClass(s.key)} 
            style={`left:${s.rect.l}%;top:${s.rect.t}%;width:${s.rect.w}%;height:${s.rect.h}%;`} 
            aria-label={`${s.label}`} 
            aria-pressed={mode === 'parts' ? activeKey === s.key : undefined} 
            onpointerenter={(e) => onHotEnter(s, e)} 
            onpointerleave={(e) => onHotLeave(s, e)} 
            onfocus={(e) => onHotFocus(s, e)} 
            onclick={(e) => handleClick(s, e)}
            >
                <span class="dot"></span>
                <span class="tag">{s.label}</span>
            </button>
        {/each}

        {#if mode === 'dashboard' && open && tip}
            <div class="tip {tip.placement}" class:visible={tipVisible} style={`left:${tip.left}px; top:${tip.top}px; --arrow-x:${tip.arrowX}px;`} bind:this={tipEl} role="tooltip">
                <div class="tip-head">
                    <span class="tip-title">{sections.find((s: ResolvedSection) => s.key === open)?.label}</span>
                    <span class="badge {telemetry[open].state.toLowerCase()}">{telemetry[open].state}</span>
                </div>
                <dl class="tip-metrics">
                    {#each telemetry[open].metrics as m}
                        <div class="row"><dt>{m.label}</dt><dd>{m.value}</dd></div>
                    {/each}
                </dl>
            </div>
        {/if}
    </div>

    <div class="caption">
        <span class="type">{def.label}</span>
        <span class="tagline">{def.tagline}</span>
    </div>
</div>

<style>
    .bd {
        width: 70%;
        margin: 0 auto;
		--ink: var(--bme-ink, #1b2733);
		--muted: var(--bme-muted, #6b7a8d);
		--border: var(--bme-border, #e2e8ef);
		--blue: var(--bme-dark-blue, #10456e);
		--blue-d: var(--bme-darker-blue, #0c3358);
	}

	.bd.wide {
		width: 70%;
		margin: 0 auto;
	}

	.stage {
		position: relative;
		width: 100%;
		border-radius: 12px;
		overflow: visible;
		user-select: none;
	}

	.stage img {
		display: block;
		width: 100%;
		height: auto;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: #fff;
	}

	.hot {
		position: absolute;
		margin: 0;
		padding: 0;
		border: 1.5px solid transparent;
		border-radius: 8px;
		background: transparent;
		cursor: default;
		transition: background 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
	}

	.hot .dot {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 22px;
		height: 22px;
		transform: translate(-50%, -50%);
		border-radius: 50%;
		background: var(--dot, var(--blue));
		box-shadow: 0 0 0 2.5px rgba(255, 255, 255, 0.9), 0 1px 5px rgba(0, 0, 0, 0.35);
		opacity: 0.72;
		display: flex;
		align-items: center;
		justify-content: center;
		color: #fff;
		font-size: 12px;
		font-weight: 800;
		line-height: 1;
		transition: transform 160ms ease, opacity 160ms ease, background 160ms ease;
	}

	.stage:not(.parts) .hot[data-state='normal'] { --dot: #1f9d4d; }
	.stage:not(.parts) .hot[data-state='warning'] { --dot: #e0a400; }
	.stage:not(.parts) .hot[data-state='attention'] { --dot: #e0342a; }

	.hot .tag {
		position: absolute;
		left: 50%;
		bottom: calc(100% + 6px);
		transform: translateX(-50%) translateY(4px);
		white-space: nowrap;
		font-size: 11px;
		font-weight: 700;
		color: #fff;
		background: var(--blue-d);
		padding: 3px 8px;
		border-radius: 999px;
		opacity: 0;
		pointer-events: none;
		transition: opacity 140ms ease, transform 140ms ease;
	}

	.hot:hover,
	.hot:focus-visible,
	.hot.hovered {
		outline: none;
	}

	.hot:hover .dot,
	.hot:focus-visible .dot,
	.hot.hovered .dot {
		opacity: 1;
		transform: translate(-50%, -50%) scale(1.25);
	}

	.hot:hover .tag,
	.hot:focus-visible .tag,
	.hot.hovered .tag {
		opacity: 1;
		transform: translateX(-50%) translateY(0);
	}

	.stage.parts .hot.can-click {
		cursor: pointer;
	}

	.hot.can-click .dot {
		opacity: 0.8;
	}
	.hot.dim {
		cursor: not-allowed;
	}

	.hot.dim .dot {
		background: var(--muted);
		opacity: 0.35;
	}

	.hot.dim .tag {
		background: var(--muted);
	}

	.hot.active {
		background: rgba(16, 69, 110, 0.16);
		border-color: var(--blue);
		box-shadow: 0 0 0 3px rgba(16, 69, 110, 0.18);
		animation: pulse 1.6s ease-in-out infinite;
	}

	.hot.active .dot {
		opacity: 1;
		background: var(--blue-d);
		transform: translate(-50%, -50%) scale(1.3);
	}

	@keyframes pulse {
		0%,
		100% {
			box-shadow: 0 0 0 3px rgba(16, 69, 110, 0.16);
		}
		50% {
			box-shadow: 0 0 0 7px rgba(16, 69, 110, 0.06);
		}
	}

	.tip {
		position: fixed;
		z-index: 1000;
		transform: translateX(-50%);
		min-width: 168px;
		max-width: 230px;
		background: var(--bme-surface);
		border: 1px solid var(--border);
		border-radius: 10px;
		box-shadow: 0 10px 30px rgba(12, 51, 88, 0.18);
		padding: 10px 12px;
		pointer-events: none;
		opacity: 0;
		transition: opacity 140ms ease;
	}

	.tip.visible {
		opacity: 1;
	}

	.tip.above {
		transform: translateX(-50%) translateY(-100%);
	}

	.tip::after {
		content: '';
		position: absolute;
		left: var(--arrow-x, 50%);
		width: 10px;
		height: 10px;
		background: var(--bme-surface);
		border: 1px solid var(--border);
		transform: translateX(-50%) rotate(45deg);
	}

	.tip.above::after {
		bottom: -6px;
		border-top: none;
		border-left: none;
	}

	.tip.below::after {
		top: -6px;
		border-bottom: none;
		border-right: none;
	}

	.tip-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 8px;
	}

	.tip-title {
		font-size: 13px;
		font-weight: 600;
		color: var(--blue-d);
	}

	.badge {
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		padding: 2px 7px;
		border-radius: 999px;
		white-space: nowrap;
	}

	.badge.normal {
		color: #1f7a34;
		background: #e6f4ea;
	}

	:root[data-theme='dark'] .badge.normal {
		color: #9adf6c;
		background: #1e3212;
	}

	.badge.warning {
		color: #9a6a05;
		background: #fdf1d9;
	}

	:root[data-theme='dark'] .badge.warning {
		color: #ffcc66;
		background: #3a2f0f;
	}

	.badge.attention {
		color: #b02525;
		background: #fbe4e4;
	}

	:root[data-theme='dark'] .badge.attention {
		color: #ff9d8f;
		background: #3a1c18;
	}

	.tip-metrics {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.tip-metrics .row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}

	.tip-metrics dt {
		font-size: 12px;
		color: var(--muted);
	}

	.tip-metrics dd {
		margin: 0;
		font-size: 12px;
		font-weight: 700;
		color: var(--ink);
	}

	.caption {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 5px;
		margin-top: 10px;
		flex-wrap: wrap;
	}

	.caption .type {
		font-size: 13px;
		font-weight: 600;
		color: var(--blue-d);
	}
    
	.caption .tagline {
		font-size: 12px;
		color: var(--muted);
	}

	@media (max-width: 560px) {
		.bd {
            width: 100%;
        }

		.bd.wide {
			width: 100%;
		}

		.hot .tag {
			font-size: 10px;
		}

		.tip {
			position: fixed !important;
			left: 120px !important;
			right: 12px !important;
			transform: none !important;
			width: auto !important;
			min-width: 0 !important;
			max-width: none !important;
			max-height: min(60vh, 320px);
			overflow-y: auto;
			pointer-events: auto;
		}

		.tip.above {
			transform: translateY(-100%) !important;
		}

		.tip::after {
			display: none;
		}
	}
</style>
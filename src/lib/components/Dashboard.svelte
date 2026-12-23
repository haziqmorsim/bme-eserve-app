<script lang="ts">
	import type { Boiler } from '$lib/types';
	import { isStaffRole } from '$lib/roles';
	import Boiler3D from '$lib/components/Boiler3D.svelte';
	import TrendChart from '$lib/components/TrendChart.svelte';
	import { grateFor, resolveSections } from '$lib/boiler-design';
	import { untrack } from 'svelte';
	import { page } from '$app/stores';
	import { live, stepValue } from '$lib/stores/live.svelte';
	import { addItem } from '$lib/stores/quote';
	import { addToast } from '$lib/stores/toast';
	import { invalidateAll } from '$app/navigation';
	import InspectionRecorder from '$lib/components/InspectionRecorder.svelte';
	import LogSheetForm from '$lib/components/LogSheetForm.svelte';
	import ActionEditor from '$lib/components/ActionEditor.svelte';
	import type { SectionReadingRow } from '$lib/boiler-design';
	import {
		levelFor, baselineIndex, pointsByMetric, seriesFor, GROUP_LABELS,
		type MetricRow, type TelemetryRow, type RulRow, type AlertItem
	} from '$lib/telemetry';

	let {
		boiler,
		readings = [],
		metrics = [],
		telemetry = [],
		rul = [],
		motors = [],
		maintenance = [],
		metricGroups = [],
		motorCells = [],
		baselines = [],
		indicators = [],
		indicatorStatus = [],
		inspection = null,
		inspectionItems = [],
		findings = [],
		tubeReadings = [],
		dailyLogs = [],
		programme = null,
		actions = [],
		kpis = null,
		projects = [],
		boilerProjects = [],
		activeProjectId = null,
		supabase = null,
		profile = null
	}: {
		boiler: Boiler;
		readings?: SectionReadingRow[];
		metrics?: MetricRow[];
		telemetry?: TelemetryRow[];
		rul?: RulRow[];
		motors?: any[];
		maintenance?: any[];
		metricGroups?: any[];
		motorCells?: any[];
		baselines?: any[];
		indicators?: any[];
		indicatorStatus?: any[];
		inspection?: any;
		inspectionItems?: any[];
		findings?: any[];
		tubeReadings?: any[];
		dailyLogs?: any[];
		programme?: any;
		actions?: any[];
		kpis?: any;
		projects?: any[];
		boilerProjects?: any[];
		activeProjectId?: string | null;
		supabase?: any;
		profile?: any;
	} = $props();

	const resolvedProject = $derived.by(() => {
		const ids = new Set(
			(boilerProjects as any[])
				.filter((bp) => bp.boiler_id === boiler.id)
				.map((bp) => bp.project_id)
		);
		if (!ids.size) return null;

		const matches = (projects as any[]).filter((p) => ids.has(p.id));
		if (!matches.length) return null;

		if (activeProjectId && ids.has(activeProjectId)) {
			return matches.find((p) => p.id === activeProjectId) ?? null;
		}

		return [...matches].sort((a, b) => a.project_no.localeCompare(b.project_no))[0];
	});

	type SubTab = 'overview' | 'trends' | 'motors' | 'alerts' | 'analytics' | 'indicators' | 'inspection' | 'logsheet' | 'programme' | 'maintenance';
	const SUB_TABS: SubTab[] = ['overview', 'trends', 'motors', 'alerts', 'analytics', 'indicators', 'inspection', 'logsheet', 'programme', 'maintenance'];
	const SUB_LABELS: Record<SubTab, string> = {
		overview: 'Overview',
		trends: 'Trends',
		motors: 'Motors',
		alerts: 'Alerts',
		analytics: 'Analytics',
		indicators: 'Indicators',
		inspection: 'Inspection',
		logsheet: 'Log Sheet',
		programme: 'Programme',
		maintenance: 'Maintenance'
	};

	const urlSub = $page.url.searchParams.get('sub') as SubTab | null;
	let sub = $state<SubTab>(urlSub && SUB_TABS.includes(urlSub) ? urlSub : 'overview');

	const INTERVALS = [
		{ value: 1, label: '1 hour' },
		{ value: 3, label: '3 hours' },
		{ value: 12, label: '12 hours' },
		{ value: 24, label: '24 hours' }
	];
	let tickHours = $state(1);

	$effect(() => {
		sub;
		tickHours = 1;
	});

	const def = $derived(grateFor(boiler.code, boiler.name));
	const sections = $derived(resolveSections(def, []));
	const sectionLabel = (key: string | null) =>
		(key ? def.sections.find((s: any) => s.key === key)?.label : null) ?? 'General';

	const byMetric = $derived(pointsByMetric(telemetry));

	const latest = $derived.by(() => {
		const out: Record<string, { v: number; t: string }> = {};
		for (const m of metrics as MetricRow[]) {
			const pts = byMetric[m.metric_key];
			if (pts?.length) {
				const last = pts[pts.length - 1];
				out[m.metric_key] = { v: last.v, t: last.t };
			}
		}
		return out;
	});

	const fmt = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));

	const baseIndex = $derived(baselineIndex(baselines as any[]));
	const baseFor = (metricKey: string) => baseIndex[`${boiler.id}:${metricKey}`];

	const LIVE_MS = 5000;

	let liveMotors = $state<any[] | null>(null);
	let motorKey = $state('');

	function stepMotor(mo: any) {
		const jitter = (val: number, rating: number, lo: number, hi: number) => {
			const r = Number(rating) || 1;
			let next = Number(val) + (Math.random() - 0.5) * r * 0.05;
			next = Math.max(r * lo, Math.min(r * hi, next));
			return Math.round(next * 100) / 100;
		};
		return {
			...mo,
			vibration: jitter(mo.vibration, mo.vibration_limit, 0.12, 1.08),
			current_a: jitter(mo.current_a, mo.current_rating_a, 0.45, 1.05),
			power_kw: jitter(mo.power_kw, mo.power_rating_kw, 0.45, 1.05)
		};
	}

	$effect(() => {
		const key = boiler.code ?? '';
		if (key === untrack(() => motorKey)) return;
		motorKey = key;
		liveMotors = (untrack(() => motors) as any[]).map((m) => ({ ...m }));
	});

	$effect(() => {
		const id = setInterval(() => {
			const mo = untrack(() => liveMotors);
			if (mo) liveMotors = mo.map(stepMotor);
		}, LIVE_MS);
		return () => clearInterval(id);
	});

	const baseLatest = $derived.by(() => {
		const shared = live.valuesFor(boiler.id);
		return Object.keys(shared).length ? shared : latest;
	});

	let simValues = $state<Record<string, { v: number; t: string }> | null>(null);
	let simKey = $state('');

	$effect(() => {
		const key = `${boiler.id}|${(metrics as MetricRow[]).map((m) => m.metric_key).join(',')}`;
		if (key === untrack(() => simKey)) return;
		simKey = key;
		const now = new Date().toISOString();
		const base = untrack(() => baseLatest);
		const seeded: Record<string, { v: number; t: string }> = {};
		for (const m of untrack(() => metrics) as MetricRow[]) {
			const b = base[m.metric_key];
			if (b) seeded[m.metric_key] = { v: b.v, t: b.t ?? now };
		}
		simValues = seeded;
	});

	$effect(() => {
		const id = setInterval(() => {
			if (typeof document !== 'undefined' && document.hidden) return;
			const cur = untrack(() => simValues);
			if (!cur) return;
			const now = new Date().toISOString();
			const next: Record<string, { v: number; t: string }> = {};
			for (const m of untrack(() => metrics) as MetricRow[]) {
				const c = cur[m.metric_key];
				if (c) next[m.metric_key] = { v: stepValue(c.v, m), t: now };
			}
			simValues = next;
		}, LIVE_MS);
		return () => clearInterval(id);
	});

	const effLatest = $derived(simValues && Object.keys(simValues).length ? simValues : baseLatest);
	const effMotors = $derived(liveMotors ?? motors);

	const visibleOverview = $derived(
		(metrics as any[]).filter((m) => m.show_in_overview !== false)
	);
	const visibleTrends = $derived(
		(metrics as any[]).filter((m) => m.show_in_trends !== false)
	);

	const overviewCards = $derived.by(() => {
		const cards = (visibleOverview as MetricRow[]).map((m) => {
			const l = effLatest[m.metric_key];
			return {
				key: m.metric_key,
				label: m.label,
				value: l ? `${fmt(l.v)} ${m.unit}`.trim() : '—',
				level: l ? levelFor(l.v, m, baseFor(m.metric_key)) : ('normal' as const),
				colour: m.colour
			};
		});
		return cards;
	});

	const alerts = $derived.by(() => {
		const out: AlertItem[] = [];
		for (const m of metrics as MetricRow[]) {
			const l = effLatest[m.metric_key];
			if (!l) continue;
			const level = levelFor(l.v, m, baseFor(m.metric_key));
			if (level === 'normal') continue;
			out.push({
				metric_key: m.metric_key,
				label: m.label,
				unit: m.unit,
				value: l.v,
				level,
				sectionKey: m.section_key,
				sectionLabel: sectionLabel(m.section_key),
				minNormal: Number(m.min_normal),
				maxNormal: Number(m.max_normal),
				at: l.t
			});
		}
		return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'attention' ? -1 : 1));
	});

	const groups = $derived.by(() => {
		const map = new Map<string, MetricRow[]>();
		for (const m of metrics as any[]) {
			if (!m.group_key || m.show_in_analytics === false) continue;
			if (!map.has(m.group_key)) map.set(m.group_key, []);
			map.get(m.group_key)!.push(m);
		}

		const configured = (metricGroups as any[]).filter((g) => g.is_visible !== false);
		const order = configured.length
			? configured.map((g) => g.group_key)
			: [...map.keys()];

		return order
			.filter((key) => (map.get(key)?.length ?? 0) > 0)
			.map((key) => ({
				key,
				label: configured.find((g) => g.group_key === key)?.label ?? GROUP_LABELS[key] ?? key,
				series: map.get(key)!.map((m) => seriesFor(m, byMetric[m.metric_key] ?? []))
			}));
	});

	const liveReadings = $derived.by(() => {
		const rows: SectionReadingRow[] = [];
		for (const s of def.sections as { key: string }[]) {
			const ms = (metrics as MetricRow[]).filter((m) => m.section_key === s.key);
			if (!ms.length) continue;

			let state: 'Normal' | 'Warning' | 'Attention' = 'Normal';
			const out = ms.map((m) => {
				const l = effLatest[m.metric_key];
				const lv = l ? levelFor(l.v, m, baseFor(m.metric_key)) : 'normal';
				if (lv === 'attention') state = 'Attention';
				else if (lv === 'warning' && state === 'Normal') state = 'Warning';
				return { label: m.label, value: l ? `${fmt(l.v)} ${m.unit}`.trim() : '\u2014' };
			});

			rows.push({ section_key: s.key, state, metrics: out });
		}
		return rows.length ? rows : (readings as SectionReadingRow[]);
	});

	const rulRows = $derived.by(() =>
		[...(rul as any[])]
			.filter((r) => r.is_visible !== false)
			.map((r) => ({ ...r, label: r.label || sectionLabel(r.section_key) }))
			.sort((a, b) => a.rul_percent - b.rul_percent)
	);

	const rulLevel = (p: number) => (p < 25 ? 'attention' : p < 50 ? 'warning' : 'normal');

	const indicatorRows = $derived.by(() => {
		const byKey = new Map((indicatorStatus as any[]).map((s) => [s.indicator_key, s]));
		return (indicators as any[])
			.filter((i) => i.is_visible !== false)
			.map((i) => {
				const s = byKey.get(i.indicator_key);
				return {
					...i,
					value: s?.value ?? null,
					level: (s?.level ?? 'none') as 'normal' | 'warning' | 'attention' | 'none',
					breachDays: s?.breach_days ?? 0,
					day: s?.day ?? null,
					unavailable: i.formula === 'unavailable'
				};
			})
			.sort((a, b) => {
				const rank = { attention: 0, warning: 1, normal: 2, none: 3 } as Record<string, number>;
				return rank[a.level] - rank[b.level] || (a.sort_order ?? 0) - (b.sort_order ?? 0);
			});
	});

	const indicatorAlerts = $derived(indicatorRows.filter((r) => r.level === 'attention').length);

	const findingByItem = $derived(
		new Map((findings as any[]).map((f) => [f.item_id, f]))
	);

	const inspectionGroups = $derived.by(() => {
		const out: { key: string; category: string; code: string; label: string; items: any[] }[] = [];
		for (const it of inspectionItems as any[]) {
			const key = `${it.category}:${it.group_code}`;
			let g = out.find((x) => x.key === key);
			if (!g) {
				g = { key, category: it.category, code: it.group_code, label: it.group_label, items: [] };
				out.push(g);
			}
			g.items.push({ ...it, finding: findingByItem.get(it.id) ?? null });
		}
		return out;
	});

	const inspectionTotals = $derived.by(() => {
		let ok = 0, attention = 0, na = 0, pending = 0;
		for (const it of inspectionItems as any[]) {
			const r = findingByItem.get(it.id)?.result ?? 'pending';
			if (r === 'ok') ok++;
			else if (r === 'attention') attention++;
			else if (r === 'na') na++;
			else pending++;
		}
		const assessed = ok + attention;
		return { ok, attention, na, pending, assessed, percent: assessed ? Math.round((ok / assessed) * 100) : null };
	});

	const resultLabel = (r: string) =>
		r === 'ok' ? 'OK' : r === 'attention' ? 'Attention' : r === 'na' ? 'N/A' : 'Pending';

	const logRows = $derived(
		[...(dailyLogs as any[])].sort(
			(a, b) => b.log_date.localeCompare(a.log_date) || a.shift.localeCompare(b.shift)
		)
	);

	const metricLabel = (key: string) =>
		(metrics as any[]).find((m) => m.metric_key === key)?.label ?? key;

	const PHASE_LABELS: Record<string, string> = {
		baseline: 'Phase 1 — Baseline audit',
		setup: 'Phase 2 — System set-up',
		managed: 'Phase 3 — Managed assessment'
	};

	const openActions = $derived(
		(actions as any[]).filter((a) => a.status === 'open' || a.status === 'in_progress')
	);
	const closedActions = $derived(
		(actions as any[]).filter((a) => a.status === 'done' || a.status === 'cancelled')
	);
	const isOverdue = (a: any) =>
		a.due_date && (a.status === 'open' || a.status === 'in_progress') && a.due_date < new Date().toISOString().slice(0, 10);

	const onTimeRate = $derived(
		kpis && kpis.assessments_due > 0
			? Math.round((kpis.assessments_on_time / kpis.assessments_due) * 100)
			: null
	);

	const isStaff = $derived(isStaffRole(profile?.role));

	let reportBusy = $state(false);

	async function downloadReport() {
		if (!supabase || reportBusy) return;
		reportBusy = true;
		try {
			const { data: resp, error } = await supabase.functions.invoke('condition-report', {
				body: { boiler_id: boiler.id }
			});

			if (error || !resp?.ok || !resp?.pdf_base64) {
				addToast(resp?.error ?? 'Could not generate the condition report. Please try again.', 'error');
				return;
			}

			const binary = atob(resp.pdf_base64);
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

			const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
			const a = document.createElement('a');
			a.href = url;
			a.download = resp.filename ?? `condition-report-${boiler.code}.pdf`;
			document.body.appendChild(a);
			a.click();
			a.remove();
			URL.revokeObjectURL(url);

			addToast('Condition report downloaded.');
		} catch (e) {
			console.error('Condition report download failed:', e);
			addToast('Could not generate the condition report. Please try again.', 'error');
		} finally {
			reportBusy = false;
		}
	}

	let recording = $state(false);
	let showLogForm = $state(false);
	let editingAction = $state<{ row: any | null } | null>(null);

	const triggerText = (i: any) =>
		i.trigger_value === null || i.trigger_value === undefined
			? '—'
			: `${i.trigger_op === 'above' ? '>' : '<'} ${i.trigger_value}${i.unit ? ' ' + i.unit : ''}` +
			  (i.trigger_days > 1 ? ` for ${i.trigger_days}d` : '');

	const DEFAULT_CELLS = [
		{ id: 'vib', label: 'VIB', unit: 'mm/s', source_field: 'vibration', rating_field: 'vibration_limit' },
		{ id: 'amp', label: 'AMP', unit: '', source_field: 'current_a', rating_field: 'current_rating_a' },
		{ id: 'kw', label: 'kW', unit: '', source_field: 'power_kw', rating_field: 'power_rating_kw' }
	];

	const cells = $derived.by(() => {
		const configured = (motorCells as any[]).filter((c) => c.is_visible !== false);
		return configured.length
			? [...configured].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
			: DEFAULT_CELLS;
	});

	const cellValue = (mo: any, cell: any) => {
		const raw = Number(mo[cell.source_field]);
		if (!Number.isFinite(raw)) return '—';
		return cell.source_field === 'vibration' ? raw.toFixed(1) : String(Math.round(raw));
	};

	const cellRating = (mo: any, cell: any) => {
		if (!cell.rating_field) return cell.unit || '';
		const r = Number(mo[cell.rating_field]);
		if (!Number.isFinite(r)) return cell.unit || '';
		return `${Math.round(r)}${cell.unit ?? ''}`;
	};

	const cellLevel = (mo: any, cell: any) => {
		if (!cell.rating_field) return '';
		const r = Number(mo[cell.rating_field]);
		const v = Number(mo[cell.source_field]);
		if (!Number.isFinite(r) || !Number.isFinite(v) || r === 0) return '';
		const ratio = v / r;
		return ratio >= 1 ? 'attention' : ratio >= 0.85 ? 'warning' : 'normal';
	};

	const when = (iso: string) => new Date(iso).toLocaleString();

	const motorLevel = (m: any) => {
		const ratios = [
			Number(m.vibration) / Number(m.vibration_limit || 1),
			Number(m.current_a) / Number(m.current_rating_a || 1),
			Number(m.power_kw) / Number(m.power_rating_kw || 1)
		];
		const worst = Math.max(...ratios);
		if (worst >= 1) return 'attention';
		if (worst >= 0.85) return 'warning';
		return 'normal';
	};

	const money = (n: number | null) => {
		if (n === null || n === undefined) return '—';
		return n >= 1000 ? `RM${Math.round(n / 100) / 10}k` : `RM${Math.round(n)}`;
	};

	const dueDays = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

	let adding = $state<string | null>(null);

	function addMaintenancePart(row: any) {
		const p = row.parts;
		if (!p) {
			addToast('This item is not linked to a catalogue part yet. Please contact us to order it.', 'error');
			return;
		}
		adding = row.id;
		addItem({
			partId: p.id,
			partNumber: p.part_number,
			partName: p.name,
			boilerCode: boiler.code,
			componentName: p.components?.name ?? 'Maintenance',
			price: p.price ?? 'undefined',
			priceMin: p.price_min ?? p.price ?? 0,
			priceMax: p.price_max ?? p.price ?? 0,
			quantity: 1
		});
		addToast(`${p.name} added to cart.`);
		setTimeout(() => (adding = null), 900);
	}

	const hasData = $derived(metrics.length > 0 && telemetry.length > 0);

	const subCounts = $derived<Partial<Record<SubTab, number>>>({
		alerts: alerts.length,
		indicators: indicatorAlerts,
		programme: kpis?.actions_overdue ?? 0,
		maintenance: maintenance.length
	});
</script>

<div>
	<h2 class="title">
		{#if resolvedProject}
			{resolvedProject.project_no}{#if resolvedProject.name}&nbsp;({resolvedProject.name}){/if}
		{/if}
	</h2>
	{#if boiler.name}<p class="desc">{boiler.name}</p>{/if}

	<div class="subtabs">
		<button class="stab" class:active={sub === 'overview'} onclick={() => (sub = 'overview')}>Overview</button>
		<button class="stab" class:active={sub === 'trends'} onclick={() => (sub = 'trends')}>Trends</button>
		<button class="stab" class:active={sub === 'motors'} onclick={() => (sub = 'motors')}>Motors</button>
		<button class="stab" class:active={sub === 'alerts'} onclick={() => (sub = 'alerts')}>
			Alerts{#if alerts.length}<span class="pill">{alerts.length}</span>{/if}
		</button>
		<button class="stab" class:active={sub === 'analytics'} onclick={() => (sub = 'analytics')}>Analytics</button>
		<button class="stab" class:active={sub === 'indicators'} onclick={() => (sub = 'indicators')}>
			Indicators{#if indicatorAlerts}<span class="pill">{indicatorAlerts}</span>{/if}
		</button>
		<button class="stab" class:active={sub === 'inspection'} onclick={() => (sub = 'inspection')}>Inspection</button>
		<button class="stab" class:active={sub === 'logsheet'} onclick={() => (sub = 'logsheet')}>Log Sheet</button>
		<button class="stab" class:active={sub === 'programme'} onclick={() => (sub = 'programme')}>
			Programme{#if kpis?.actions_overdue}<span class="pill">{kpis.actions_overdue}</span>{/if}
		</button>
		<button class="stab" class:active={sub === 'maintenance'} onclick={() => (sub = 'maintenance')}>
			Maintenance{#if maintenance.length}<span class="pill">{maintenance.length}</span>{/if}
		</button>
	</div>

	<select class="sub-select" bind:value={sub} aria-label="Dashboard section">
		{#each SUB_TABS as t (t)}
			<option value={t}>{SUB_LABELS[t]}{subCounts[t] ? ` (${subCounts[t]})` : ''}</option>
		{/each}
	</select>

	{#if sub === 'overview'}
		<div class="card design-card">
			<div class="design-head">
				<h3><span class="live-dot" aria-hidden="true"></span>Boiler Schematic</h3>
				<span class="hint mouse-only">Drag to rotate, right-drag to move, scroll to zoom. Click a section to view its readings.</span>
				<span class="hint touch-only">Swipe sideways to rotate, pinch to zoom. Tap a section to view its readings.</span>
			</div>
			<Boiler3D {def} {sections} mode="dashboard" boilerCode={boiler.code} readings={liveReadings} imageUrl={boiler.design_image_url} />
		</div>

		{#if !hasData}
			<div class="card empty">No telemetry has been recorded for this boiler yet.</div>
		{:else}
			<div class="grid">
				{#each overviewCards as c (c.key)}
					<div class="card spec" class:warn={c.level === 'warning'} class:att={c.level === 'attention'}>
						<span class="k">{c.label}</span>
						<span class="v" style={`color:${c.colour}`}>{c.value}</span>
					</div>
				{/each}
			</div>
		{/if}

	{:else if sub === 'trends'}
		{#if !hasData}
			<div class="card empty">No telemetry has been recorded for this boiler yet.</div>
		{:else}
			<div class="toolbar">
				<p class="lead">Component metrics over the last 24 hours.</p>
				<label class="ivl">
					<span>Interval</span>
					<select bind:value={tickHours}>
						{#each INTERVALS as i (i.value)}<option value={i.value}>{i.label}</option>{/each}
					</select>
				</label>
			</div>
			<div class="charts">
				{#each visibleTrends as m (m.metric_key)}
					<div class="card chart">
						<h4 style={`color:${m.colour}`}>{m.label}{m.unit ? ` ${m.unit}` : ''}</h4>
						<TrendChart series={[seriesFor(m, byMetric[m.metric_key] ?? [])]} height={150} {tickHours} />
					</div>
				{/each}
			</div>
		{/if}

		<h3 class="sect">Remaining Useful Life</h3>
		{#if rulRows.length === 0}
			<div class="card empty">No remaining-life estimates for this boiler yet.</div>
		{:else}
			<div class="card pad">
				{#each rulRows as r (r.section_key)}
					<div class="rul">
						<div class="rul-top">
							<span class="rul-name">{r.label}</span>
							<span class="rul-val {rulLevel(r.rul_percent)}">{r.rul_percent}% · ~{r.rul_days} days</span>
						</div>
						<div class="bar"><div class="fill {rulLevel(r.rul_percent)}" style={`width:${r.rul_percent}%`}></div></div>
						{#if r.last_service}<span class="rul-sub">Last serviced {new Date(r.last_service).toLocaleDateString()}</span>{/if}
					</div>
				{/each}
			</div>
		{/if}

	{:else if sub === 'motors'}
			{#if effMotors.length === 0}
				<div class="card empty">No motor data has been recorded for this boiler yet.</div>
			{:else}
				<div class="toolbar">
					<p class="lead">Rotating equipment, measured against each drive's own rating.</p>
				</div>
				<div class="motors">
					{#each effMotors as m (m.id)}
						<div class="card motor {motorLevel(m)}">
							<div class="m-head">
								<div>
									<span class="m-name">{m.name}</span>
									<span class="m-code">{m.code}</span>
								</div>
								<span class="m-dot {motorLevel(m)}" aria-label={motorLevel(m)}></span>
							</div>
							<div class="m-grid" style={`grid-template-columns: repeat(${Math.max(cells.length, 1)}, 1fr)`}>
								{#each cells as cell (cell.id)}
									<div class="m-cell">
										<span class="m-k">{cell.label}</span>
										<span class="m-v {cellLevel(m, cell)}">{cellValue(m, cell)}</span>
										<span class="m-sub">{cellRating(m, cell)}</span>
									</div>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			{/if}

	{:else if sub === 'indicators'}
		<div class="toolbar">
			<p class="lead">
				Derived from readings already collected. Each is compared against this boiler's own baseline and trended - a trigger fires only once a breach is sustained.
			</p>
			<button class="rep-btn" onclick={downloadReport} disabled={reportBusy || !supabase}>
				{reportBusy ? 'Preparing...' : 'Monthly report'}
			</button>
		</div>

		{#if indicatorRows.length === 0}
			<div class="card empty">No early-warning indicators are configured.</div>
		{:else}
			<div class="ind-list">
				{#each indicatorRows as i (i.indicator_key)}
					<div class="card ind {i.level}">
						<div class="ind-head">
							<span class="ind-name">{i.label}</span>
							{#if i.unavailable}
								<span class="ind-tag none">No data source</span>
							{:else if i.level === 'none'}
								<span class="ind-tag none">Awaiting data</span>
							{:else}
								<span class="ind-val {i.level}">{i.value}{i.unit ? ` ${i.unit}` : ''}</span>
								<span class="ind-tag {i.level}">{i.level}</span>
							{/if}
						</div>

						<p class="ind-warn">{i.early_warning}</p>

						<div class="ind-meta">
							<span><span class="ind-k">Trigger</span> {triggerText(i)}</span>
							{#if i.breachDays > 0}
								<span><span class="ind-k">Breached</span> {i.breachDays} day{i.breachDays === 1 ? '' : 's'} running</span>
							{/if}
							{#if i.day}<span><span class="ind-k">As of</span> {i.day}</span>{/if}
						</div>

						{#if i.level === 'attention' || i.level === 'warning'}
							<p class="ind-action">{i.suggested_action}</p>
						{/if}
					</div>
				{/each}
			</div>
		{/if}

	{:else if sub === 'inspection'}
		{#if recording && isStaff}
			<InspectionRecorder
				boilerId={boiler.id}
				inspection={inspection?.status === 'complete' ? null : inspection}
				{inspectionItems}
				findings={inspection?.status === 'complete' ? [] : findings}
				tubeReadings={inspection?.status === 'complete' ? [] : tubeReadings}
				{supabase}
				onclose={() => (recording = false)} />
		{:else}
			<div class="toolbar">
				<p class="lead">Annual condition assessment against the checklist. Photos and tube readings attach to the current inspection.</p>
				{#if isStaff}
					<button class="rep-btn" onclick={() => (recording = true)}>
						{!inspection ? '+ Start Inspection' : inspection.status === 'complete' ? '+ New Inspection' : 'Continue Inspection'}
					</button>
				{/if}
			</div>

			{#if !inspection}
				<div class="card empty">
					No annual inspection has been recorded for this boiler yet.
					The checklist has {inspectionItems.length} items across {inspectionGroups.length} sections.
				</div>
			{:else}
				<div class="card insp-head">
					<div>
						<span class="insp-date">Inspected {inspection.inspected_on}</span>
						{#if inspection.inspector}<span class="insp-by">by {inspection.inspector}</span>{/if}
						<span class="insp-status {inspection.status}">{inspection.status === 'complete' ? 'Complete' : 'Draft'}</span>
					</div>
					<div class="insp-score">
						{#if inspectionTotals.percent !== null}
							<span class="insp-pct">{inspectionTotals.percent}%</span>
							<span class="insp-sub">{inspectionTotals.ok} of {inspectionTotals.assessed} checks passed</span>
						{:else}
							<span class="insp-sub">Nothing assessed yet</span>
						{/if}
					</div>
				</div>

				{#if inspection.summary}
					<div class="card insp-summary">{inspection.summary}</div>
				{/if}

				{#each inspectionGroups as g (g.key)}
					<div class="card insp-grp">
						<div class="insp-grp-head">
							<span class="insp-code">{g.code}</span>
							<span class="insp-grp-name">{g.label}</span>
							<span class="insp-cat">{g.category === 'mechanical' ? 'Mechanical' : 'Instrumentation'}</span>
						</div>
						<ul class="insp-items">
							{#each g.items as it (it.id)}
								{@const res = it.finding?.result ?? 'pending'}
								<li>
									<span class="insp-dot {res}"></span>
									<span class="insp-label">{it.label}</span>
									<span class="insp-res {res}">{resultLabel(res)}</span>
									{#if it.finding?.note}<span class="insp-note">{it.finding.note}</span>{/if}
									{#if it.finding?.photo_url}
										<a class="insp-photo" href={it.finding.photo_url} target="_blank" rel="noopener noreferrer">Photo</a>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/each}

				{#if tubeReadings.length > 0}
					<h3 class="sect">Tube Thickness Readings</h3>
					<div class="card pad">
						{#each tubeReadings as t (t.id)}
							{@const thin = t.minimum_mm !== null && Number(t.reading_mm) < Number(t.minimum_mm)}
							<div class="tt-row">
								<span class="tt-loc">{t.location}</span>
								<span class="tt-val {thin ? 'attention' : ''}">{t.reading_mm} mm</span>
								<span class="tt-min">{t.minimum_mm ? `min ${t.minimum_mm} mm` : ''}</span>
								{#if t.note}<span class="tt-note">{t.note}</span>{/if}
							</div>
						{/each}
					</div>
				{/if}
			{/if}
		{/if}

	{:else if sub === 'logsheet'}
		<div class="toolbar">
			<p class="lead">Daily operator record. Covers what no sensor reports — blowdown, grab-sample results and shift observations.</p>
			{#if isStaff}
				<button class="rep-btn" onclick={() => (showLogForm = true)}>+ New Log Sheet</button>
			{/if}
		</div>

		{#if logRows.length === 0}
			<div class="card empty">No operator log sheets have been recorded for this boiler yet.</div>
		{:else}
			<div class="log-list">
				{#each logRows as l (l.id)}
					<div class="card log">
						<div class="log-head">
							<span class="log-date">{l.log_date}</span>
							<span class="log-shift">{l.shift === 'night' ? 'Night' : 'Day'} shift</span>
							{#if l.operator}<span class="log-op">{l.operator}</span>{/if}
							<span class="log-bd {l.blowdown_done ? 'done' : 'missed'}">
								{l.blowdown_done
									? `Blowdown${l.blowdown_minutes ? ` ${l.blowdown_minutes} min` : ''}`
									: 'No blowdown'}
							</span>
						</div>
						{#if l.boiler_daily_log_readings?.length}
							<div class="log-readings">
								{#each l.boiler_daily_log_readings as r (r.metric_key)}
									<span class="log-r"><span class="log-rk">{metricLabel(r.metric_key)}</span> {r.value}</span>
								{/each}
							</div>
						{/if}
						{#if l.notes}<p class="log-notes">{l.notes}</p>{/if}
					</div>
				{/each}
			</div>
		{/if}

	{:else if sub === 'programme'}
		<div class="card prog-head">
			<div>
				<span class="prog-phase">{PHASE_LABELS[programme?.phase ?? 'baseline']}</span>
				{#if programme?.phase_started_on}
					<span class="prog-sub">Since {programme.phase_started_on}</span>
				{/if}
			</div>
			{#if programme?.next_review_on}
				<div class="prog-review">
					<span class="prog-k">Next review</span>
					<span>{programme.next_review_on}</span>
				</div>
			{/if}
		</div>

		<div class="grid kpi-grid">
			<div class="card spec">
				<span class="k">Assessments on time</span>
				<span class="v">{onTimeRate === null ? '—' : `${onTimeRate}%`}</span>
				<span class="kpi-sub">{kpis?.assessments_on_time ?? 0} of {kpis?.assessments_due ?? 0} in 12 months</span>
			</div>
			<div class="card spec">
				<span class="k">Open actions</span>
				<span class="v">{kpis?.actions_open ?? 0}</span>
				<span class="kpi-sub">{kpis?.actions_overdue ?? 0} overdue</span>
			</div>
			<div class="card spec">
				<span class="k">Escalations</span>
				<span class="v">{kpis?.escalations_12m ?? 0}</span>
				<span class="kpi-sub">Raised in 12 months</span>
			</div>
		</div>

		<div class="toolbar">
			<h3 class="sect nm">Action Register</h3>
			{#if isStaff}
				<button class="rep-btn" onclick={() => (editingAction = { row: null })}>+ Raise Action</button>
			{/if}
		</div>
		{#if openActions.length === 0 && closedActions.length === 0}
			<div class="card empty">No actions have been raised for this boiler.</div>
		{:else}
			<div class="act-list">
				{#each [...openActions, ...closedActions] as a (a.id)}
					<div class="card act" class:overdue={isOverdue(a)} class:closed={a.status === 'done' || a.status === 'cancelled'}>
						<div class="act-main">
							<span class="act-title">{a.title}</span>
							{#if a.detail}<span class="act-detail">{a.detail}</span>{/if}
						</div>
						<span class="act-src">{a.source}</span>
						{#if a.owner}<span class="act-owner">{a.owner}</span>{:else}<span class="act-owner">—</span>{/if}
						<span class="act-due" class:overdue={isOverdue(a)}>{a.due_date ?? '—'}</span>
						<span class="act-status {a.status}">{a.status.replace('_', ' ')}</span>
						{#if isStaff}
							<button class="adm-link act-edit" onclick={() => (editingAction = { row: a })}>Edit</button>
						{/if}
					</div>
				{/each}
			</div>
		{/if}

	{:else if sub === 'maintenance'}
		{#if maintenance.length === 0}
			<div class="card empty">Nothing is due for replacement on this boiler right now.</div>
		{:else}
			<div class="toolbar">
				<p class="lead">{maintenance.length} item{maintenance.length === 1 ? '' : 's'} past their replacement date.</p>
			</div>
			<div class="mt-list">
				{#each maintenance as row (row.id)}
					<div class="card mt-row">
						<span class="mt-date">{row.due_on}</span>
						<span class="mt-part">{row.part_name}</span>
						<span class="mt-reason">{row.reason}</span>
						<span class="mt-overdue">{dueDays(row.due_on)} d overdue</span>
						<!-- <span class="mt-hrs">{row.est_hours ? `${Math.round(row.est_hours)}h` : '—'}</span> -->
						<!-- <span class="mt-cost">{money(row.est_cost)}</span> -->
						 <button class="mt-add" onclick={() => addMaintenancePart(row)} disabled={adding === row.id || !row.parts} title={row.parts ? 'Add this part to cart' : 'Not linked to a catalogue part'}>
							{adding === row.id? 'Added to Cart' : 'Add to Cart'}
						 </button>
					</div>
				{/each}
			</div>
		{/if}

	{:else if sub === 'alerts'}
		{#if !hasData}
			<div class="card empty">No telemetry has been recorded for this boiler yet.</div>
		{:else if alerts.length === 0}
			<div class="card empty">All metrics are within their normal range.</div>
		{:else}
			<div class="toolbar">
				<p class="lead">Metrics currently outside their normal operating range.</p>
			</div>
			<div class="alerts">
				{#each alerts as a (a.metric_key)}
					<div class="card alert {a.level}">
						<span class="dot {a.level}" aria-hidden="true"></span>
						<div class="a-body">
							<div class="a-line">
								<span class="a-sect">{a.sectionLabel}</span>
								<span class="a-sep">·</span>
								<span class="a-metric">{a.label}</span>
								<span class="a-val">{fmt(a.value)} {a.unit}</span>
							</div>
							<span class="a-sub">
								Normal range {a.minNormal}–{a.maxNormal} {a.unit} · {when(a.at)}
							</span>
						</div>
						<span class="a-tag {a.level}">{a.level}</span>
					</div>
				{/each}
			</div>
		{/if}

	{:else}
		{#if !hasData}
			<div class="card empty">No telemetry has been recorded for this boiler yet.</div>
		{:else}
			<div class="toolbar">
				<p class="lead">Related metrics plotted together over the last 24 hours.</p>
				<label class="ivl">
					<span>Interval</span>
					<select bind:value={tickHours}>
						{#each INTERVALS as i (i.value)}<option value={i.value}>{i.label}</option>{/each}
					</select>
				</label>
			</div>
			<div class="stack">
				{#each groups as g (g.key)}
					<div class="card chart">
						<h4>{g.label}</h4>
						<div class="legend">
							{#each g.series as s (s.key)}
								<span class="lg"><span class="dot" style={`background:${s.colour}`}></span>{s.label}</span>
							{/each}
						</div>
						<TrendChart series={g.series} height={190} fill={false} {tickHours} />
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>

{#if showLogForm && isStaff}
	<LogSheetForm
		boilerId={boiler.id}
		{metrics}
		{supabase}
		onclose={() => (showLogForm = false)} />
{/if}

{#if editingAction && isStaff}
	<ActionEditor
		boilerId={boiler.id}
		action={editingAction.row}
		{supabase}
		onclose={() => (editingAction = null)} />
{/if}

<style>
	.title { margin: 0 0 6px; font-size: 22px; }
	.title-project { font-weight: 400; color: var(--bme-muted); }
	.desc { color: var(--bme-muted); margin: 0 0 16px; max-width: 60ch; }
	.lead { color: var(--bme-muted); font-size: 13px; margin: 0; }

	.rep-btn {
		flex: 0 0 auto;
		padding: 8px 16px;
		border: 1px solid var(--bme-dark-blue);
		border-radius: 8px;
		background: var(--bme-dark-blue);
		color: #ffffff;
		font: inherit;
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
		white-space: nowrap;
	}
	.rep-btn:hover:not(:disabled) { background: var(--bme-darker-blue); }
	.rep-btn:disabled { opacity: 0.55; cursor: not-allowed; }

	.toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
		margin-bottom: 14px;
	}

	.ivl { display: inline-flex; align-items: center; gap: 8px; flex: 0 0 auto; }
	.ivl span { font-size: 12.5px; font-weight: 600; color: var(--bme-muted); white-space: nowrap; }
	.ivl select { width: auto; min-width: 130px; margin-top: 0; padding: 7px 10px; font-size: 13px; }

	/* tabs share each row evenly, so a wrapped row never leaves an orphan or a wide gap */
	.subtabs { display: flex; justify-content: flex-start; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }

	.stab {
		position: relative;
		overflow: visible;
		display: inline-flex; align-items: center; justify-content: center; gap: 7px;
		flex: 1 1 auto;
		padding: 8px 18px; border: 1px solid var(--bme-border); border-radius: 8px;
		background: var(--bme-surface); color: var(--bme-muted);
		font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer;
		transition: background-color var(--t-fast) var(--ease), color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
	}

	.stab.active { background: var(--bme-dark-blue); border-color: var(--bme-dark-blue); color: #ffffff; }

	@media (max-width: 1440px) {
		.subtabs { gap: 6px; }
		.stab { padding: 8px 12px; }
	}

	.sub-select {
		display: none;
		width: 100%;
		margin: 0 0 18px;
		padding: 11px 13px;
		font-size: 14px;
		font-weight: 700;
		border: 1px solid var(--bme-dark-blue);
		color: var(--bme-dark-blue);
	}

	.pill {
		position: absolute;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		top: 0;
		right: 0;
		min-width: 20px;
		height: 20px;
		transform: translate(50%, -50%);
		pointer-events: none;
		background: var(--bme-red); color: #ffffff;
		font-size: 12px; font-weight: 700; line-height: 1;
		padding: 0 6px; border-radius: 999px;
	}

	.design-card { padding: 16px 18px; margin-bottom: 20px; }
	.design-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
	.design-head h3 {
		margin: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 14px;
		color: var(--bme-darker-blue, #0c3358);
	}
	.design-head .hint { font-size: 12px; color: var(--bme-muted); }

	.live-dot {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--bme-red, #e0342a);
		box-shadow: 0 0 0 0 rgba(224, 52, 42, 0.65);
		animation: live-blink 1.6s ease-in-out infinite;
	}

	@keyframes live-blink {
		0% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(224, 52, 42, 0.55);
		}
		70% {
			opacity: 0.35;
			box-shadow: 0 0 0 6px rgba(224, 52, 42, 0);
		}
		100% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(224, 52, 42, 0);
		}
	}

	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
	.spec { padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; border-left: 3px solid transparent; }
	/* .spec.warn { border-left-color: var(--bme-amber); }
	.spec.att { border-left-color: var(--bme-red); } */
	.k { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bme-muted); }
	.v { font-size: 18px; font-weight: 700; }

	.charts { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
	.stack { display: flex; flex-direction: column; gap: 14px; }
	.chart { padding: 14px 16px; }
	.chart h4 { margin: 0 0 10px; font-size: 13px; font-weight: 700; }

	.legend { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 8px; }
	.lg { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--bme-muted); }
	.dot { width: 9px; height: 9px; border-radius: 50%; flex: 0 0 auto; }

	.sect { font-size: 15px; margin: 26px 0 12px; color: var(--bme-dark-blue); }
	.sect.nm { margin: 0; }
	.pad { padding: 6px 18px 14px; }

	.rul { padding: 12px 0; border-bottom: 1px solid var(--bme-border); }
	.rul:last-child { border-bottom: none; }
	.rul-top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 7px; flex-wrap: wrap; }
	.rul-name { font-size: 13.5px; font-weight: 600; color: var(--bme-ink); }
	.rul-val { font-size: 12.5px; font-weight: 700; }
	.rul-val.normal { color: var(--bme-green); }
	.rul-val.warning { color: var(--bme-amber); }
	.rul-val.attention { color: var(--bme-red); }
	.rul-sub { display: block; margin-top: 6px; font-size: 11.5px; color: var(--bme-muted); }

	.bar { height: 8px; border-radius: 999px; background: var(--bme-border); overflow: hidden; }
	.fill { height: 100%; border-radius: 999px; }
	.fill.normal { background: var(--bme-green); }
	.fill.warning { background: var(--bme-amber); }
	.fill.attention { background: var(--bme-red); }

	.alerts { display: flex; flex-direction: column; gap: 10px; }
	.alert { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-left: 3px solid transparent; }
	/* .alert.warning { border-left-color: var(--bme-amber); }
	.alert.attention { border-left-color: var(--bme-red); } */

	.alert .dot {
		width: 10px; height: 10px; margin-top: 7px;
		align-self: flex-start;
		animation: pulse 1.8s ease-in-out infinite;
	}
	.alert .dot.warning { background: var(--bme-amber); }
	.alert .dot.attention { background: var(--bme-red); }

	@keyframes pulse {
		0%, 100% { opacity: 1; }
		55% { opacity: 0.3; }
	}

	.a-body { flex: 1; min-width: 0; }
	.a-line { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
	.a-sect { font-weight: 700; font-size: 13.5px; color: var(--bme-ink); }
	.a-sep { color: var(--bme-muted); }
	.a-metric { font-size: 13.5px; color: var(--bme-ink); }
	.a-val { font-weight: 700; font-size: 13.5px; color: var(--bme-ink); }
	.a-sub { display: block; margin-top: 4px; font-size: 12px; color: var(--bme-muted); }

	.a-tag {
		flex: 0 0 auto; font-size: 10.5px; font-weight: 700;
		text-transform: uppercase; letter-spacing: 0.03em;
		padding: 3px 8px; border-radius: 4px;
	}
	.a-tag.warning { background: #fff3d6; color: #97700a; }
	.a-tag.attention { background: #fbe3e0; color: #8e261b; }

	:root[data-theme='dark'] .a-tag.warning { background: #3a2f0f; color: #ffcc66; }
	:root[data-theme='dark'] .a-tag.attention { background: #3a1c18; color: #ff9d8f; }

	.motors { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 14px; }
	.motor { padding: 14px 16px; border-left: 3px solid transparent; }
	/* .motor.warning { border-left-color: var(--bme-amber); }
	.motor.attention { border-left-color: var(--bme-red); } */
 
	.m-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
	.m-name { display: block; font-size: 14px; font-weight: 700; color: var(--bme-ink); }
	.m-code { display: block; margin-top: 2px; font-size: 11px; color: var(--bme-muted); }
 
	.m-dot { width: 10px; height: 10px; border-radius: 50%; flex: 0 0 auto; margin-top: 3px; }
	.m-dot.normal {
		background: var(--bme-green, #6cb33f);
		box-shadow: 0 0 0 0 rgba(108, 179, 63, 0.65);
		animation: dot-blink-normal 1.6s ease-in-out infinite;
	}
 
	.m-dot.warning {
		background: var(--bme-amber, #f2a900);
		box-shadow: 0 0 0 0 rgba(242, 169, 0, 0.65);
		animation: dot-blink-warning 1.6s ease-in-out infinite;
	}
 
	.m-dot.attention {
		background: var(--bme-red, #c0392b);
		box-shadow: 0 0 0 0 rgba(192, 57, 43, 0.65);
		animation: dot-blink-attention 1.6s ease-in-out infinite;
	}
 
	@keyframes dot-blink-normal {
		0% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(108, 179, 63, 0.55);
		}
		70% {
			opacity: 0.35;
			box-shadow: 0 0 0 6px rgba(108, 179, 63, 0);
		}
		100% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(108, 179, 63, 0);
		}
	}
 
	@keyframes dot-blink-warning {
		0% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(242, 169, 0, 0.55);
		}
		70% {
			opacity: 0.35;
			box-shadow: 0 0 0 6px rgba(242, 169, 0, 0);
		}
		100% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(242, 169, 0, 0);
		}
	}
 
	@keyframes dot-blink-attention {
		0% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(192, 57, 43, 0.55);
		}
		70% {
			opacity: 0.35;
			box-shadow: 0 0 0 6px rgba(192, 57, 43, 0);
		}
		100% {
			opacity: 1;
			box-shadow: 0 0 0 0 rgba(192, 57, 43, 0);
		}
	}
 
	.m-grid { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--bme-border); border-radius: 8px; overflow: hidden; }
	.m-cell { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 10px 6px; border-right: 1px solid var(--bme-border); }
	.m-cell:last-child { border-right: none; }
	.m-k { font-size: 10px; font-weight: 700; letter-spacing: 0.06em; color: var(--bme-muted); }
	.m-v { font-size: 19px; font-weight: 700; color: var(--bme-ink); line-height: 1.1; }
	.m-v.normal { color: var(--bme-green); }
	.m-v.warning { color: var(--bme-amber); }
	.m-v.attention { color: var(--bme-red); }
	.m-sub { font-size: 10.5px; color: var(--bme-muted); }

	.mt-list { display: flex; flex-direction: column; gap: 8px; }
 
	.mt-row {
		display: grid;
		grid-template-columns: 96px minmax(120px, 1.4fr) minmax(110px, 1.2fr) auto auto;
		align-items: center;
		gap: 12px;
		padding: 12px 16px;
	}
 
	.mt-date { font-size: 12px; color: var(--bme-muted); font-variant-numeric: tabular-nums; }
	.mt-part { font-size: 13.5px; font-weight: 700; color: var(--bme-ink); }
	.mt-reason { font-size: 13px; color: var(--bme-muted); }
	.mt-overdue { font-size: 11.5px; font-weight: 700; color: var(--bme-red); white-space: nowrap; }
	.mt-hrs { font-size: 12.5px; color: var(--bme-muted); text-align: right; }
	.mt-cost { font-size: 12.5px; font-weight: 700; color: var(--bme-amber); text-align: right; }
 
	.mt-add {
		padding: 7px 12px; border-radius: 8px; border: 1px solid var(--bme-dark-blue);
		background: var(--bme-dark-blue); color: #ffffff;
		font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap;
	}
	.mt-add:hover:not(:disabled) { background: var(--bme-darker-blue); }
	.mt-add:disabled { opacity: 0.5; cursor: not-allowed; }
	@media (max-width: 768px) {
		.mt-add { min-height: 40px; }
	}

	.ind-list { display: flex; flex-direction: column; gap: 12px; }
	.ind { padding: 16px 18px; border-left: 3px solid transparent; }
	.ind.warning { border-left-color: var(--bme-amber); }
	.ind.attention { border-left-color: var(--bme-red); }

	.ind-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
	.ind-name { flex: 1; font-size: 14px; font-weight: 700; color: var(--bme-ink); }
	.ind-val { font-size: 16px; font-weight: 700; color: var(--bme-ink); }
	.ind-val.warning { color: var(--bme-amber); }
	.ind-val.attention { color: var(--bme-red); }

	.ind-tag {
		flex: 0 0 auto; font-size: 10.5px; font-weight: 700;
		text-transform: uppercase; letter-spacing: 0.03em;
		padding: 3px 8px; border-radius: 4px;
	}
	.ind-tag.none { background: var(--bme-surface-2); color: var(--bme-muted); }
	.ind-tag.normal { background: #e4f3d8; color: #2f5e18; }
	.ind-tag.warning { background: #fff3d6; color: #97700a; }
	.ind-tag.attention { background: #fbe3e0; color: #8e261b; }

	:root[data-theme='dark'] .ind-tag.normal { background: #1e3212; color: #9adf6c; }
	:root[data-theme='dark'] .ind-tag.warning { background: #3a2f0f; color: #ffcc66; }
	:root[data-theme='dark'] .ind-tag.attention { background: #3a1c18; color: #ff9d8f; }

	.ind-warn { margin: 6px 0 0; font-size: 13px; color: var(--bme-muted); }

	.ind-meta { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 10px; font-size: 12px; color: var(--bme-muted); }
	.ind-k { font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; margin-right: 4px; }

	.ind-action {
		margin: 10px 0 0; padding: 9px 12px;
		background: var(--bme-surface-2); border-radius: 8px;
		font-size: 12.5px; line-height: 1.5; color: var(--bme-ink);
	}

	.insp-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 18px; margin-bottom: 14px; flex-wrap: wrap; }
	.insp-date { font-size: 14px; font-weight: 700; color: var(--bme-ink); }
	.insp-by { margin-left: 8px; font-size: 12.5px; color: var(--bme-muted); }
	.insp-status { margin-left: 10px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; padding: 3px 8px; border-radius: 4px; background: var(--bme-surface-2); color: var(--bme-muted); }
	.insp-status.complete { background: #e4f3d8; color: #2f5e18; }
	:root[data-theme='dark'] .insp-status.complete { background: #1e3212; color: #9adf6c; }
	.insp-score { text-align: right; }
	.insp-pct { display: block; font-size: 22px; font-weight: 700; color: var(--bme-dark-blue); }
	.insp-sub { font-size: 11.5px; color: var(--bme-muted); }
	.insp-summary { padding: 14px 18px; margin-bottom: 14px; font-size: 13px; color: var(--bme-ink); }

	.insp-grp { padding: 0; margin-bottom: 12px; overflow: hidden; }
	.insp-grp-head { display: flex; align-items: center; gap: 10px; padding: 11px 16px; background: var(--bme-surface-2); border-bottom: 1px solid var(--bme-border); }
	.insp-code { width: 22px; height: 22px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 5px; background: var(--bme-dark-blue); color: #fff; font-size: 11.5px; font-weight: 700; }
	.insp-grp-name { flex: 1; font-size: 13.5px; font-weight: 700; color: var(--bme-ink); }
	.insp-cat { font-size: 11px; color: var(--bme-muted); text-transform: uppercase; letter-spacing: 0.03em; }

	.insp-items { list-style: none; margin: 0; padding: 0; }
	.insp-items li { display: flex; align-items: center; gap: 10px; padding: 9px 16px; border-bottom: 1px solid var(--bme-border); flex-wrap: wrap; }
	.insp-items li:last-child { border-bottom: none; }
	.insp-dot { width: 9px; height: 9px; border-radius: 50%; flex: 0 0 auto; background: var(--bme-border); }
	.insp-dot.ok { background: var(--bme-green); }
	.insp-dot.attention { background: var(--bme-red); }
	.insp-dot.na { background: var(--bme-muted); }
	.insp-label { flex: 1; min-width: 200px; font-size: 13px; color: var(--bme-ink); }
	.insp-res { font-size: 11.5px; font-weight: 700; color: var(--bme-muted); }
	.insp-res.ok { color: var(--bme-green); }
	.insp-res.attention { color: var(--bme-red); }
	.insp-note { flex-basis: 100%; font-size: 12px; color: var(--bme-muted); padding-left: 19px; }
	.insp-photo { font-size: 12px; color: var(--bme-dark-blue); }

	.tt-row { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--bme-border); flex-wrap: wrap; }
	.tt-row:last-child { border-bottom: none; }
	.tt-loc { flex: 1; min-width: 160px; font-size: 13px; color: var(--bme-ink); }
	.tt-val { font-size: 13.5px; font-weight: 700; color: var(--bme-ink); }
	.tt-val.attention { color: var(--bme-red); }
	.tt-min, .tt-note { font-size: 11.5px; color: var(--bme-muted); }

	.log-list { display: flex; flex-direction: column; gap: 10px; }
	.log { padding: 13px 16px; }
	.log-head { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
	.log-date { font-size: 13.5px; font-weight: 700; color: var(--bme-ink); }
	.log-shift, .log-op { font-size: 12.5px; color: var(--bme-muted); }
	.log-bd { margin-left: auto; font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px; }
	.log-bd.done { background: #e4f3d8; color: #2f5e18; }
	.log-bd.missed { background: var(--bme-surface-2); color: var(--bme-muted); }
	:root[data-theme='dark'] .log-bd.done { background: #1e3212; color: #9adf6c; }
	.log-readings { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 9px; }
	.log-r { font-size: 12.5px; color: var(--bme-ink); }
	.log-rk { color: var(--bme-muted); margin-right: 4px; }
	.log-notes { margin: 9px 0 0; font-size: 12.5px; color: var(--bme-muted); }

	.prog-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 15px 18px; margin-bottom: 14px; flex-wrap: wrap; }
	.prog-phase { display: block; font-size: 15px; font-weight: 700; color: var(--bme-dark-blue); }
	.prog-sub { font-size: 12px; color: var(--bme-muted); }
	.prog-review { text-align: right; font-size: 13px; color: var(--bme-ink); }
	.prog-k { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bme-muted); }
	.kpi-grid { margin-bottom: 8px; grid-template-columns: 1fr 1fr 1fr; }
	.kpi-sub { font-size: 11px; color: var(--bme-muted); }

	.act-list { display: flex; flex-direction: column; gap: 8px; }
	.act { display: grid; grid-template-columns: 1fr 90px 90px 92px 96px auto; align-items: center; gap: 12px; padding: 12px 16px; border-left: 3px solid transparent; }
	.act.overdue { border-left-color: var(--bme-red); }
	.act.closed { opacity: 0.6; }
	.act-title { display: block; font-size: 13.5px; font-weight: 700; color: var(--bme-ink); }
	.act-detail { display: block; margin-top: 3px; font-size: 12px; color: var(--bme-muted); }
	.act-src, .act-owner { font-size: 11.5px; color: var(--bme-muted); text-align: center; text-transform: capitalize; }
	.act-due { font-size: 12.5px; color: var(--bme-muted); text-align: right; font-variant-numeric: tabular-nums; }
	.act-due.overdue { color: var(--bme-red); font-weight: 700; }
	.act-status { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; padding: 3px 8px; border-radius: 4px; text-align: center; background: var(--bme-surface-2); color: var(--bme-muted); }
	.act-edit { flex: 0 0 auto; white-space: nowrap; }
	.act-status.in_progress { background: #fff3d6; color: #97700a; }
	.act-status.done { background: #e4f3d8; color: #2f5e18; }
	:root[data-theme='dark'] .act-status.in_progress { background: #3a2f0f; color: #ffcc66; }
	:root[data-theme='dark'] .act-status.done { background: #1e3212; color: #9adf6c; }

	@media (max-width: 860px) {
		.act { grid-template-columns: 1fr auto; row-gap: 6px; }
		.act-main { grid-column: 1 / -1; }
		.act-src, .act-owner, .act-due, .act-status, .act-edit { grid-column: auto; }
	}

	.empty { padding: 2rem 1.5rem; text-align: center; color: var(--bme-muted); }

	@media (max-width: 860px) {
		.mt-row {
			grid-template-columns: 1fr auto;
			row-gap: 6px;
		}
		.mt-date { grid-column: 1 / -1; }
		.mt-part { grid-column: 1; }
		.mt-reason { grid-column: 1; }
		.mt-overdue, .mt-hrs, .mt-cost { grid-column: 2; text-align: right; }
		.mt-add { grid-column: 1 / -1; }
	}

	@media (max-width: 640px) {
		.grid { grid-template-columns: repeat(2, 1fr); }
		.subtabs { display: none; }
		.sub-select { display: block; }
		.motors { grid-template-columns: 1fr; }
	}
</style>
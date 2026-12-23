<script lang="ts">
    import { stackable } from '$lib/actions/stackable';
    import ForecastTrendChart from "./ForecastTrendChart.svelte";
    import RunJobButton from "$lib/components/analytics/RunJobButton.svelte";

    let { data } = $props();

    const projects = $derived(Object.entries(data.byProject));
    const fmtQty = (n: number | null) => (n == null ? '—' : Number(n).toLocaleString());
    const fmtErr = (n: number | null | undefined) => (n == null ? '—' : Number(n).toFixed(2));
    const fmtDate = (s: string | null) => s
        ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-MY', { year: 'numeric', month: 'long' })
        : '—';
    const fmtWhen = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('en-MY') : '—');

    let showLater = $state(false);

    const visible = $derived(
        showLater ? data.replacements : data.replacements.filter((i) => i.bucket !== 'later')
    );

    const fmtDay = (s: string | null) =>
        s
            ? new Date(s + 'T00:00:00').toLocaleDateString('en-MY', {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
            })
            : '—';

    const dueLabel = (d: number) => {
        if (d < 0) return `${Math.abs(d)} days overdue`;
        if (d === 0) return 'Due today';
        if (d === 1) return 'Due tomorrow';
        return `in ${d} days`;
    };

    const months = (d: number | null) => (d == null ? '—' : (d / 30.44).toFixed(1));

    const METHOD_LABEL: Record<string, string> = {
        naive: 'Repeat last month',
        wma3: 'Weighted average',
        wma2: 'Weighted average',
        last1: 'Last month',
        ses: 'Exp. smoothing',
        croston: 'Croston',
        sba: 'Croston (SBA)'
    };

    const PATTERN_LABEL: Record<string, string> = {
        smooth: 'Steady',
        erratic: 'Erratic',
        intermittent: 'Occasional',
        lumpy: 'Occasional, variable',
        new: 'New'
    };

    const PATTERN_HELP: Record<string, string> = {
        smooth: 'Ordered most months in similar amounts.',
        erratic: 'Ordered most months, but the amount swings a lot.',
        intermittent: 'Ordered every few months in similar amounts.',
        lumpy: 'Ordered every few months, and the amount swings a lot.',
        new: 'Too few orders to tell a pattern yet.'
    };

    let fm: any = $derived(data.forecastRun?.metrics ?? {});
    let rm: any = $derived(data.replacementRun?.metrics ?? {});
    const patternEntries = $derived(
        Object.entries((fm.patterns ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1])
    );
</script>

<section class="wrap">
    <header>
        <div class="title-row">
            <h2>Demand forecast by project</h2>
            <RunJobButton
                type="run_forecasts"
                label="Re-run forecast"
                doneMessage="Forecast updated."
                disabled={!data.canRun}
                disabledReason="Your role is read-only, so you can't start a run."
                busyInitially={data.forecastRunning}
            />
        </div>
        {#if data.period}
            <p class="sub">
                Projected for {fmtDate(data.period)}
                {#if data.forecastGeneratedAt}· Generated at {fmtWhen(data.forecastGeneratedAt)}{/if}
            </p>
        {/if}

        {#if data.forecastRun}
            <div class="model card" class:failed={data.forecastRun.status === 'failed'}>
                {#if data.forecastRun.status === 'failed'}
                    <p><strong>The last run failed</strong> ({fmtWhen(data.forecastRun.started_at)}): {data.forecastRun.error}</p>
                {:else if fm.mae != null && fm.naive_mae != null}
                    <p>
                        <strong>How accurate is this?</strong> Replayed against {fm.backtest_points} past months of real
                        orders across {fm.scored_series} parts, forecasts were off by <strong>{fmtErr(fm.mae)}</strong> units a month on average, against
                        {fmtErr(fm.naive_mae)} for simply repeating last month
                        {#if fm.improvement_pct != null}
                            (<span class:good={fm.improvement_pct > 0} class:bad={fm.improvement_pct < 0}>{fm.improvement_pct > 0 ? `${fm.improvement_pct}% better` : `${Math.abs(fm.improvement_pct)}% worse`}</span>)
                        {/if}.
                    </p>
                {:else}
                    <p>{data.forecastRun.notes ?? 'Not enough order history yet to test accuracy.'}</p>
                {/if}
                {#if patternEntries.length}
                    <div class="patterns">
                        {#each patternEntries as [p, n] (p)}
                            <span class="pat {p}" title={PATTERN_HELP[p] ?? ''}>{PATTERN_LABEL[p] ?? p}: {n}</span>
                        {/each}
                    </div>
                {/if}
                <p class="meta">
                    Last run {fmtWhen(data.forecastRun.finished_at ?? data.forecastRun.started_at)} · {data.forecastRun.triggered_by}
                    · {data.forecastRun.model_version}
                </p>
            </div>
        {/if}

        <div class="legend">
            <span><i class="swatch solid"></i>Observed monthly demand</span>
            <span><i class="swatch dashed"></i>Forecast</span>
            <span><i class="swatch band"></i>Range</span>
        </div>
    </header>

    {#if projects.length === 0}
        <p class="empty">No forecasts yet. They appear after the weekly job runs{#if data.canRun}, or press Re-run forecast{/if}.</p>
    {:else}
        {#each projects as [project, rows] (project)}
            <div class="project">
                <h3>{project}</h3>
                <table use:stackable>
                    <thead>
                        <tr>
                            <th style="text-align: center;">Part</th>
                            <th class="num boiler-col">Boiler</th>
                            <th class="chart-col">Trend</th>
                            <th class="num">Predicted</th>
                            <th class="num">Range</th>
                            <th class="model-col">Model</th>
                            <th class="num">History</th>
                        </tr>
                    </thead>
                    <tbody>
                        {#each rows as f (f.id)}
                            <tr>
                                <td style="width: 24%;">
                                    <span class="pn">{f.part_number ?? '—'}</span>
                                    <span class="nm">{f.part_name ?? '—'}</span>
                                </td>
                                <td class="num boiler-col">{f.boiler_code ?? '—'}</td>
                                <td class="chart-col">
                                    <ForecastTrendChart
                                        history={f.history}
                                        predicted={f.predicted_qty}
                                        lower={f.lower_qty}
                                        upper={f.upper_qty}
                                    />
                                </td>
                                <td class="num strong">
                                    {fmtQty(f.predicted_qty)}
                                    <svg
                                        class="dir {f.direction}"
                                        viewBox="0 0 24 24"
                                        role="img"
                                        aria-label={f.direction === 'up'
                                            ? 'Trending up'
                                            : f.direction === 'down'
                                              ? 'Trending down'
                                              : 'Trend flat'}
                                    >
                                        {#if f.direction === 'up'}
                                            <path d="M12 20 V5 M5 12 L12 5 L19 12" />
                                        {:else if f.direction === 'down'}
                                            <path d="M12 4 V19 M5 12 L12 19 L19 12" />
                                        {:else}
                                            <path d="M4 12 H19 M12 5 L19 12 L12 19" />
                                        {/if}
                                    </svg>
                                </td>
                                <td class="num muted">{fmtQty(f.lower_qty)} - {fmtQty(f.upper_qty)}</td>
                                <td class="model-col">
                                    <span class="method">{METHOD_LABEL[f.method] ?? f.method}</span>
                                    {#if f.demand_pattern}
                                        <span class="pat {f.demand_pattern}" title={PATTERN_HELP[f.demand_pattern] ?? ''}>
                                            {PATTERN_LABEL[f.demand_pattern] ?? f.demand_pattern}
                                        </span>
                                    {/if}
                                    {#if f.backtest_points > 0}
                                        <span class="nm" class:warn={f.beatsNaive === false}>
                                            error {fmtErr(f.backtest_mae)} vs {fmtErr(f.naive_mae)}
                                        </span>
                                    {:else}
                                        <span class="nm">not tested yet</span>
                                    {/if}
                                </td>
                                <td class="num">
                                    <span class="hist" class:thin={f.history_months < 3}>
                                        {f.history_months} month(s)
                                    </span>
                                </td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {/each}
        <p class="caveat">
            Model: each part gets the method that predicted its own past orders best. "Error" is the average miss per
            month in testing, next to what repeating last month would have missed.
        </p>
    {/if}
</section>

<section class="wrap">
    <header>
        <div class="title-row">
            <h2>Predicted replacements</h2>
            <RunJobButton
                type="run_replacements"
                label="Re-run predictions"
                doneMessage="Replacement predictions updated."
                disabled={!data.canRun}
                disabledReason="Your role is read-only, so you can't start a run."
                busyInitially={data.replacementRunning}
            />
        </div>
        <p class="sub">
            Based on measured part life from service records where available, otherwise on the gaps between past orders.
            {#if data.replacementGeneratedAt}
                · Generated at {fmtWhen(data.replacementGeneratedAt)}
            {/if}
        </p>

        <div class="counts">
            <span class="pill overdue">{data.counts.overdue} overdue</span>
            <span class="pill due_soon">{data.counts.due_soon} within 30 days</span>
            <span class="pill upcoming">{data.counts.upcoming} within 90 days</span>
            <span class="pill later">{data.counts.later} later</span>
            {#if rm.sources}
                <span class="pill src">{rm.sources.service ?? 0} measured · {rm.sources.quote ?? 0} from orders</span>
            {/if}
        </div>

        {#if data.replacementRun?.status === 'failed'}
            <p class="run-error">The last run failed ({fmtWhen(data.replacementRun.started_at)}): {data.replacementRun.error}</p>
        {/if}

        <p class="caveat">
            These are estimates, not commitments. Plan around the due window, and confirm with the customer before acting on a
            low-confidence row.
        </p>
    </header>

    {#if data.replacements.length === 0}
        <p class="empty">
            {data.replacementRun?.notes ?? 'No predictions yet. They appear after the weekly job runs.'}
        </p>
    {:else}
        <table use:stackable={{ title: 2 }}>
            <thead>
                <tr>
                    <th>Project</th>
                    <th class="boiler-col">Boiler</th>
                    <th>Part</th>
                    <th>Last replaced</th>
                    <th class="num">Life</th>
                    <th>Next due</th>
                    <th class="window-col">Due window</th>
                    <th>Confidence</th>
                </tr>
            </thead>
            <tbody>
                {#each visible as r (r.id)}
                    <tr class={r.bucket}>
                        <td>
                            <span class="strong">{r.project_no ?? '—'}</span>
                            <span class="nm">{r.project_name ?? ''}</span>
                        </td>
                        <td class="mono boiler-col">{r.boiler_code ?? '—'}</td>
                        <td>
                            <span class="strong">{r.part_number ?? ''}</span>
                            <span class="nm">{r.part_name ?? ''}</span>
                        </td>
                        <td class="muted">{fmtDay(r.last_replaced_on)}</td>
                        <td class="num muted">
                            ~{months(r.interval_days)} mo
                            <span class="src-tag {r.source}">{r.source === 'service' ? 'measured' : 'from orders'}</span>
                        </td>
                        <td>
                            <span class="due">{fmtDay(r.next_due_on)}</span>
                            <span class="nm {r.bucket}">{dueLabel(r.daysUntil)}</span>
                        </td>
                        <td class="muted window-col">
                            {fmtDay(r.due_window_start)} – {fmtDay(r.due_window_end)}
                        </td>
                        <td>
                            <span class="conf {r.confidence}">{r.confidence}</span>
                            <span class="nm">{r.interval_samples} intervals / {r.asset_events} events</span>
                        </td>
                    </tr>
                {/each}
            </tbody>
        </table>

        {#if data.counts.later > 0}
            <button class="toggle" onclick={() => (showLater = !showLater)}>
                {showLater ? 'Hide' : 'Show'} {data.counts.later} due beyond 90 days
            </button>
        {/if}
    {/if}
</section>

<style>
    .wrap {
        max-width: 100%;
        margin: 0 auto;
        padding: 1.5rem;
        background-color: var(--bme-surface);
    }

    .wrap + .wrap {
        margin-top: 1.5rem;
    }

    .title-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
    }

    h2 {
        color: var(--bme-dark-blue, #004b8d);
        font-size: 1.4rem;
        margin: 0;
    }

    .sub {
        color: var(--bme-muted);
        font-size: 0.85rem;
        margin: 0.25rem 0 0.75rem;
    }

    .model {
        border-left: 4px solid var(--bme-green);
        padding: 12px 16px;
        margin-bottom: 1rem;
        font-size: 0.85rem;
        line-height: 1.5;
    }

    .model.failed {
        border-left-color: var(--bme-red);
    }

    .model p {
        margin: 0;
        color: var(--bme-ink);
    }

    .model .meta {
        margin-top: 6px;
        color: var(--bme-muted);
        font-size: 0.75rem;
    }

    .good {
        color: var(--bme-green);
        font-weight: 700;
    }

    .bad {
        color: var(--bme-red);
        font-weight: 700;
    }

    .patterns {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 8px;
    }

    .legend {
        display: flex;
        gap: 1.1rem;
        flex-wrap: wrap;
        margin-bottom: 1.5rem;
        font-size: 0.75rem;
        color: var(--bme-muted);
    }

    .legend span {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
    }

    .swatch {
        width: 16px;
        height: 0;
        display: inline-block;
    }

    .swatch.solid {
        border-top: 2px solid var(--bme-dark-blue, #004b8d);
    }

    .swatch.dashed {
        border-top: 2px dashed var(--bme-green, #6CB33F);
    }

    .swatch.band {
        height: 10px;
        background: var(--bme-green, #6CB33F);
        opacity: 0.18;
        border-radius: 2px;
        width: 8px;
    }

    .project {
        margin-bottom: 1.75rem;
    }

    h3 {
        color: var(--bme-dark-blue, #004b8d);
        font-size: 1rem;
        border-bottom: 2px solid var(--bme-muted);
        padding-bottom: 0.3rem;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.9rem;
    }

    th, td {
        text-align: left;
        padding: 0.5rem 0.6rem;
        border-bottom: 1px solid var(--bme-border);
        vertical-align: middle;
    }

    .num {
        text-align: center;
    }

    .chart-col {
        width: 20%;
        text-align: center;
    }

    .model-col {
        min-width: 140px;
    }

    .method {
        display: block;
        font-weight: 600;
        font-size: 0.82rem;
        color: var(--bme-ink);
    }

    .pat {
        display: inline-block;
        font-size: 0.68rem;
        font-weight: 700;
        letter-spacing: 0.02em;
        padding: 0.05rem 0.4rem;
        border-radius: 4px;
        margin: 2px 0;
        background: var(--bme-surface-2);
        color: var(--bme-muted);
        cursor: help;
    }

    .pat.smooth {
        background: #e8f2e0;
        color: #3f6212;
    }

    :root[data-theme='dark'] .pat.smooth {
        background: #1e3212;
        color: #9adf6c;
    }

    .pat.intermittent {
        background: var(--bme-sky);
        color: var(--bme-dark-blue);
    }

    .pat.erratic,
    .pat.lumpy {
        background: #fef3c7;
        color: #92400e;
    }

    :root[data-theme='dark'] .pat.erratic,
    :root[data-theme='dark'] .pat.lumpy {
        background: #3a2f0f;
        color: #ffcc66;
    }

    .strong {
        font-weight: 600;
        color: var(--bme-ink);
    }

    .muted {
        color: var(--bme-muted);
    }

    .pn {
        display: block;
        font-weight: 600;
    }

    .nm {
        display: block;
        color: var(--bme-muted);
        font-size: 0.8rem;
    }

    .nm.warn {
        color: #b45309;
    }

    :root[data-theme='dark'] .nm.warn {
        color: #ffcc66;
    }

    .dir {
        margin-left: 0.3rem;
        width: 15px;
        height: 15px;
        vertical-align: -2px;
        fill: none;
        stroke: currentColor;
        stroke-width: 3;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    .dir.up {
        color: var(--bme-green, #6cb33f);
    }

    .dir.down {
        color: #c1121f;
    }

    :root[data-theme='dark'] .dir.down {
        color: #ff9d8f;
    }

    .dir.flat {
        color: var(--bme-muted);
    }

    .hist {
        color: var(--bme-muted);
    }

    .hist.thin {
        color: #b45309;
        font-weight: 600;
    }

    :root[data-theme='dark'] .hist.thin {
        color: #ffcc66;
    }

    .empty {
        color: var(--bme-muted);
        padding: 2rem;
        text-align: center;
    }

    .caveat {
        color: var(--bme-muted);
        font-size: 0.78rem;
        font-style: italic;
        margin: 0 0 1.25rem;
    }

    .run-error {
        color: var(--bme-red);
        font-size: 0.82rem;
        margin: 0 0 0.75rem;
    }

    .counts {
        display: flex;
        gap: 0.5rem;
        flex-wrap: wrap;
        margin-bottom: 0.75rem;
    }

    .pill {
        font-size: 0.75rem;
        padding: 0.2rem 0.55rem;
        border-radius: 999px;
        background: var(--bme-surface-2);
        color: var(--bme-muted);
    }

    .pill.overdue {
        background: #fde8e8;
        color: #9b1c1c;
    }

    :root[data-theme='dark'] .pill.overdue {
        background: #3a1c18;
        color: #ff9d8f;
    }

    .pill.due_soon {
        background: #fef3c7;
        color: #92400e;
    }

    :root[data-theme='dark'] .pill.due_soon {
        background: #3a2f0f;
        color: #ffcc66;
    }

    .pill.upcoming {
        background: #e8f2e0;
        color: #3f6212;
    }

    :root[data-theme='dark'] .pill.upcoming {
        background: #1e3212;
        color: #9adf6c;
    }

    .pill.src {
        background: var(--bme-sky);
        color: var(--bme-dark-blue);
    }

    tr.overdue {
        background: #fef6f6;
    }

    :root[data-theme='dark'] tr.overdue {
        background: #2a1614;
    }

    tr.due_soon {
        background: #fffbeb;
    }

    :root[data-theme='dark'] tr.due_soon {
        background: #2a2410;
    }

    .nm.overdue {
        color: #9b1c1c;
        font-weight: 600;
    }

    :root[data-theme='dark'] .nm.overdue {
        color: #ff9d8f;
    }

    .nm.due_soon {
        color: #92400e;
        font-weight: 600;
    }

    :root[data-theme='dark'] .nm.due_soon {
        color: #ffcc66;
    }

    .boiler-col {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.82rem;
        white-space: nowrap;
    }

    .mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.82rem;
    }

    .due {
        display: block;
        font-weight: 600;
        color: var(--bme-ink);
    }

    .window-col {
        white-space: nowrap;
        font-size: 0.82rem;
    }

    .src-tag {
        display: block;
        font-size: 0.68rem;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        font-weight: 700;
        color: var(--bme-muted);
    }

    .src-tag.service {
        color: var(--bme-green);
    }

    .conf {
        display: inline-block;
        font-size: 0.72rem;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        padding: 0.1rem 0.4rem;
        border-radius: 4px;
        font-weight: 600;
    }

    .conf.high {
        background: #e8f2e0;
        color: #3f6212;
    }

    :root[data-theme='dark'] .conf.high {
        background: #1e3212;
        color: #9adf6c;
    }

    .conf.medium {
        background: #fef3c7;
        color: #92400e;
    }

    :root[data-theme='dark'] .conf.medium {
        background: #3a2f0f;
        color: #ffcc66;
    }

    .conf.low {
        background: var(--bme-surface-2);
        color: var(--bme-muted);
    }

    .toggle {
        margin-top: 1rem;
        background: none;
        border: 1px solid var(--bme-border);
        border-radius: 6px;
        padding: 0.4rem 0.8rem;
        font-size: 0.82rem;
        color: var(--bme-ink);
        cursor: pointer;
    }

    .toggle:hover {
        background: var(--bme-hover);
    }

    @media (max-width: 820px) {
        .chart-col,
        .model-col,
        .window-col {
            display: none;
        }
    }

    @media (max-width: 860px) {
        .boiler-col {
            display: none;
        }
    }
</style>
<script lang="ts">
    import { stackable } from '$lib/actions/stackable';
    import { Download, Check, Circle } from '@lucide/svelte';
    import RunJobButton from '$lib/components/analytics/RunJobButton.svelte';

    let { data } = $props();

    const totalTextLabels = $derived(
        data.stats.labelsFromChat + data.stats.labelsFromEnquiries
    );

    const enquiryProgress = $derived(
        data.stats.enquiriesTotal > 0
            ? Math.round(
                ((data.stats.enquiriesTotal - data.stats.enquiriesUntagged) / data.stats.enquiriesTotal) * 100
             )
            : 0
    );

    const pct = (n: number, of: number) => (of > 0 ? Math.min(100, (n / of) * 100) : 0);
    const asPct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(Number(v) * 1000) / 10}%`);
    const when = (s: string | null | undefined) =>
        s ? new Date(s).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

    let live: any = $derived(data.model.live);
    let lm: any = $derived(live?.metrics ?? {});

    function result(run: any): { label: string; cls: string } {
        if (run.status === 'running') return { label: 'Running', cls: 'running' };
        if (run.status === 'failed') return { label: 'Failed', cls: 'failed' };
        if (run.status === 'insufficient_data') return { label: 'Not enough data', cls: 'waiting' };
        if (run.promoted) return { label: 'Live', cls: 'live' };
        return { label: 'Not promoted', cls: 'held' };
    }
</script>

<p class="intro">
    How much labelled data exists, how good the current assistant already is, and whether a trained model has
    earned its place. A model only goes live when it beats the baselines below on the newest examples.
</p>

<div class="card baseline">
    <div class="bl-main">
        <span class="bl-label">Current assistant accuracy:</span>
        {#if data.baseline.accuracy === null}
            <span class="bl-none">Not enough resolved suggestions yet.</span>
        {:else}
            <span class="bl-value">{data.baseline.accuracy}%</span>
            <span class="bl-sub">({data.baseline.correct} correct of {data.baseline.resolved} reviewed.)</span>
        {/if}
    </div>
    <p class="bl-note">
        This is the zero-shot baseline, with no training. Any model trained on the data below has to beat it to be worth
        deploying.
    </p>
</div>

<div class="sec-head">
    <h2>Part Classifier</h2>
    <div class="sec-actions">
        <a class="btn-ghost dl" href="/app/analytics/training-data/export" download>
            <Download size={15} /> Download labels (CSV)
        </a>
        <RunJobButton
            type="train_part_classifier"
            label="Train model now"
            doneMessage="Training finished. See the result below."
            disabled={!data.model.canRun}
            disabledReason="Your role is read-only, so you can't start a run."
            busyInitially={data.model.training}
        />
    </div>
</div>

<div class="card model">
    {#if live}
        <div class="live-head">
            <span class="badge live">Live</span>
            <span class="muted">{live.model_version} · trained {when(live.finished_at)} on {lm.readiness?.labels ?? live.n_train} labels</span>
        </div>
        <div class="scores">
            <div class="score">
                <span class="sv">{asPct(lm.accuracy)}</span>
                <span class="sl">Right first time</span>
            </div>
            <div class="score">
                <span class="sv">{asPct(lm.top3_accuracy)}</span>
                <span class="sl">Right part in top 3</span>
            </div>
            <div class="score">
                <span class="sv muted">{asPct(lm.baseline_catalogue_accuracy)}</span>
                <span class="sl">Catalogue search alone</span>
            </div>
            {#if lm.baseline_assistant_accuracy != null}
                <div class="score">
                    <span class="sv muted">{asPct(lm.baseline_assistant_accuracy)}</span>
                    <span class="sl">Assistant on the same {lm.chat_test_rows} chats (model: {asPct(lm.model_accuracy_on_chat)})</span>
                </div>
            {/if}
        </div>
        <p class="hint">
            Scored on the {live.n_test} newest labels, which the model did not see while learning. Its guesses appear on
            <a href="/app/analytics/suggestions">Suggestion Reviews</a> for staff only; customers still get the assistant's answer.
        </p>
    {:else}
        <p class="none">
            No trained model is live yet.
            {#if data.model.runs.length}
                The latest run: {data.model.runs[0].notes ?? result(data.model.runs[0]).label}
            {:else}
                Train one once the checklist below is complete.
            {/if}
        </p>
    {/if}

    <ul class="checklist">
        {#each data.readiness as r (r.label)}
            <li class:done={r.done}>
                <span class="ck">{#if r.done}<Check size={14} />{:else}<Circle size={14} />{/if}</span>
                <span>{r.label}</span>
                <span class="muted">{r.detail}</span>
            </li>
        {/each}
    </ul>

    {#if !data.model.configured}
        <p class="setup">
            The app is not connected to the ML service yet, so model guesses will not show on Suggestion Reviews. Set
            <code>ML_SERVICE_URL</code> and <code>ML_SERVICE_KEY</code> in the app's environment.
        </p>
    {/if}
</div>

{#if data.model.runs.length}
    <div class="card runs">
        <table use:stackable={{ layout: 'grid' }}>
            <thead>
                <tr>
                    <th>Run</th>
                    <th class="num col-hide">Train / test</th>
                    <th class="num col-hide">Parts</th>
                    <th class="num">Accuracy</th>
                    <th class="num col-hide">Catalogue</th>
                    <th class="num col-hide">Assistant</th>
                    <th>Result</th>
                </tr>
            </thead>
            <tbody>
                {#each data.model.runs as run (run.id)}
                    {@const res = result(run)}
                    {@const m = (run.metrics ?? {}) as any}
                    <tr>
                        <td>
                            <span class="pn">{when(run.started_at)}</span>
                            <span class="nm">{run.triggered_by}</span>
                        </td>
                        <td class="num col-hide">{run.n_train ?? '—'} / {run.n_test ?? '—'}</td>
                        <td class="num col-hide">{run.n_classes ?? m.readiness?.classes ?? '—'}</td>
                        <td class="num strong">{asPct(m.accuracy)}</td>
                        <td class="num col-hide">{asPct(m.baseline_catalogue_accuracy)}</td>
                        <td class="num col-hide">{asPct(m.baseline_assistant_accuracy)}</td>
                        <td>
                            <span class="badge {res.cls}">{res.label}</span>
                            {#if run.notes || run.error}
                                <span class="nm note">{run.error ?? run.notes}</span>
                            {/if}
                        </td>
                    </tr>
                {/each}
            </tbody>
        </table>
    </div>
{/if}

<h2>Label Sources</h2>
<div class="stats">
    <div class="card stat">
        <span class="s-val chat">{data.stats.labelsFromChat}</span>
        <span class="s-lbl">From chat</span>
        <span class="s-sub">{data.stats.suggestionsPending} awaiting review of {data.stats.suggestionsTotal}</span>
    </div>
    <div class="card stat">
        <span class="s-val enquiries">{data.stats.labelsFromEnquiries}</span>
        <span class="s-lbl">From enquiries</span>
        <span class="s-sub">{data.stats.enquiriesUntagged} untagged of {data.stats.enquiriesTotal}</span>
    </div>
    <div class="card stat">
        <span class="s-val intervals">{data.stats.serviceIntervals}</span>
        <span class="s-lbl">Service intervals</span>
        <span class="s-sub">from {data.stats.serviceRecords} records</span>
    </div>
    <div class="card stat">
        <span class="s-val">{totalTextLabels}</span>
        <span class="s-lbl">Total text labels</span>
        <span class="s-sub">across {data.coverage.classesTotal} catalogue parts</span>
    </div>
</div>

{#if data.stats.enquiriesUntagged > 0 || data.stats.suggestionsPending > 0}
    <div class="nudges">
        {#if data.stats.enquiriesUntagged > 0}
            <div class="card nudge">
                <div class="nudge-body">
                    <p>
                        <strong>{data.stats.enquiriesUntagged}</strong> enquiries are still untagged. These already exist -
                        tagging them adds labels without waiting for new traffic.
                    </p>
                    <div class="bar"><div class="fill" style="width:{enquiryProgress}%"></div></div>
                </div>
                <a class="nudge-cta" href="/app/enquiries">Tag enquiries</a>
            </div>
        {/if}

        {#if data.stats.suggestionsPending > 0}
            <div class="card nudge">
                <div class="nudge-body">
                    <p>
                        <strong>{data.stats.suggestionsPending}</strong> chat suggestions await staff review. Staff verdicts
                        override inferred customer signals.
                    </p>
                </div>
                <a class="nudge-cta" href="/app/analytics/suggestions">Review suggestions</a>
            </div>
        {/if}
    </div>
{/if}

<h2>Confidence Signal</h2>
{#if data.calibration.length === 0}
    <div class="card empty">No resolved suggestions yet.</div>
{:else}
    <div class="card scroll-x">
        <table use:stackable={{ layout: 'grid' }}>
            <thead>
                <tr><th>Stated confidence</th><th class="num">Reviewed</th><th class="num">Correct</th><th class="num">Accuracy</th></tr>
            </thead>
            <tbody>
                {#each data.calibration as c (c.confidence)}
                    <tr>
                        <td><span class="conf {c.confidence}">{c.confidence}</span></td>
                        <td class="num">{c.resolved}</td>
                        <td class="num">{c.correct}</td>
                        <td class="num strong">{c.accuracy_pct ?? '—'}%</td>
                    </tr>
                {/each}
            </tbody>
        </table>
        <p class="hint">
            High-confidence answers should be clearly more accurate than low-confidence ones. If they are not, the signal
            is noise and should not gate anything.
        </p>
    </div>
{/if}

<h2>Class Balance</h2>
<div class="card">
    <p class="cov-summary">
        <strong>{data.coverage.labelledClasses}</strong> of {data.coverage.classesTotal} catalogue parts have at least
        one label, <strong>{data.coverage.fivePlus}</strong> have 5 or more, and
        <strong>{data.coverage.readyClasses}</strong> have reached {data.coverage.target}.
    </p>

    {#if data.coverage.topClasses.length === 0}
        <p class="empty">No parts have labels yet.</p>
    {:else}
        <table use:stackable={{ layout: 'grid' }}>
            <thead>
                <tr><th>Part</th><th class="num">Chat</th><th class="num">Enquiries</th><th class="num">Total</th><th class="col-hide">Toward {data.coverage.target}</th></tr>
            </thead>
            <tbody>
                {#each data.coverage.topClasses as p (p.class_key)}
                    <tr>
                        <td>
                            <span class="pn">{p.part_number && p.part_number !== '-' ? p.part_number : '—'}</span>
                            <span class="nm">{p.name}{p.boiler_copies > 1 ? ` · on ${p.boiler_copies} boilers` : ''}</span>
                        </td>
                        <td class="num">{p.chat_labels}</td>
                        <td class="num">{p.enquiry_labels}</td>
                        <td class="num strong">{p.text_labels}</td>
                        <td class="barcell col-hide">
                            <div class="bar sm">
                                <div class="fill" style="width:{pct(p.text_labels, data.coverage.target)}%"></div>
                            </div>
                        </td>
                    </tr>
                {/each}
            </tbody>
        </table>
    {/if}
    <p class="hint">
        Each catalogue part is counted once, even though every boiler holds its own copy: the model learns "which part",
        and the boiler is known separately. Spread matters more than volume - a classifier needs examples <em>per part</em>.
    </p>
</div>

<style>
    h2 {
        font-size: 1rem;
        color: var(--bme-dark-blue);
        margin: 1.75rem 0 0.75rem;
    }

    .sec-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin: 1.75rem 0 0.75rem;
    }

    .sec-head h2 {
        margin: 0;
    }

    .sec-actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
    }

    .dl {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
        font-size: 0.85rem;
        font-weight: 600;
    }

    .intro {
        color: var(--bme-muted);
        font-size: 0.85rem;
        line-height: 1.5;
        margin: 0 0 20px;
    }

    .baseline {
        border-left: 4px solid var(--bme-green);
        padding: 18px;
    }

    .bl-main {
        display: flex;
        align-items: baseline;
        gap: 5px;
        flex-wrap: wrap;
    }

    .bl-label {
        color: var(--bme-muted);
        font-size: 0.85rem;
    }

    .bl-value {
        font-weight: 700;
        color: var(--bme-dark-blue);
        font-size: 0.85rem;
        line-height: 1;
    }

    .bl-sub {
        color: var(--bme-muted);
        font-size: 0.82rem;
    }

    .bl-none {
        color: var(--bme-muted);
        font-style: italic;
    }

    .bl-note {
        color: var(--bme-muted);
        font-size: 0.8rem;
        line-height: 1.5;
        margin: 10px 0 0;
    }

    .model {
        padding: 18px 20px;
    }

    .live-head {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 0.82rem;
    }

    .scores {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
        gap: 12px;
        margin: 14px 0 4px;
    }

    .score {
        display: flex;
        flex-direction: column;
        gap: 2px;
    }

    .sv {
        font-size: 1.4rem;
        font-weight: 700;
        color: var(--bme-ink);
        line-height: 1.1;
    }

    .sv.muted {
        color: var(--bme-muted);
    }

    .sl {
        font-size: 0.75rem;
        color: var(--bme-muted);
    }

    .none {
        margin: 0 0 10px;
        font-size: 0.88rem;
        color: var(--bme-ink);
        line-height: 1.5;
    }

    .checklist {
        list-style: none;
        padding: 0;
        margin: 14px 0 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 0.84rem;
    }

    .checklist li {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        color: var(--bme-ink);
    }

    .ck {
        display: inline-flex;
        color: var(--bme-muted);
    }

    .checklist li.done .ck {
        color: var(--bme-green);
    }

    .setup {
        margin: 14px 0 0;
        padding: 10px 12px;
        border-radius: 8px;
        background: var(--bme-surface-2);
        font-size: 0.8rem;
        color: var(--bme-muted);
        line-height: 1.5;
    }

    code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.78rem;
        color: var(--bme-ink);
    }

    .runs {
        margin-top: 12px;
        overflow-x: auto;
    }

    .scroll-x {
        overflow-x: auto;
    }

    .badge {
        display: inline-block;
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        padding: 0.12rem 0.5rem;
        border-radius: 4px;
        background: var(--bme-surface-2);
        color: var(--bme-muted);
    }

    .badge.live {
        background: #e8f2e0;
        color: #3f6212;
    }

    :root[data-theme='dark'] .badge.live {
        background: #1e3212;
        color: #9adf6c;
    }

    .badge.held,
    .badge.waiting {
        background: #fef3c7;
        color: #92400e;
    }

    :root[data-theme='dark'] .badge.held,
    :root[data-theme='dark'] .badge.waiting {
        background: #3a2f0f;
        color: #ffcc66;
    }

    .badge.failed {
        background: #fde8e8;
        color: #9b1c1c;
    }

    :root[data-theme='dark'] .badge.failed {
        background: #3a1c18;
        color: #ff9d8f;
    }

    .note {
        white-space: normal;
        max-width: 360px;
        margin-top: 4px;
    }

    .muted {
        color: var(--bme-muted);
    }

    .stats {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
        gap: 12px;
    }

    .stat {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 18px 20px;
    }

    .s-val {
        font-size: 1.6rem;
        font-weight: 700;
        color: var(--bme-ink);
        line-height: 1.1;
    }

    .s-val.chat {
        color: #6250d6;
    }

    :root[data-theme="dark"] .s-val.chat {
        color: var(--bme-light-purple);
    }

    .s-val.enquiries {
        color: var(--bme-dark-blue);
    }

    .s-val.intervals {
        color: #1baf7a;
    }

    :root[data-theme="dark"] .s-val.intervals {
        color: #199e70;
    }

    .s-lbl {
        font-size: 0.85rem;
        font-weight: 600;
        color: var(--bme-ink);
    }

    .s-sub {
        font-size: 0.75rem;
        color: var(--bme-muted);
    }

    .nudges {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-top: 14px;
    }

    .nudge {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 20px;
        flex-wrap: wrap;
        border-left: 4px solid var(--bme-amber);
        padding: 14px 20px;
    }

    .nudge-body {
        flex: 1;
        min-width: 220px;
    }

    .nudge p {
        margin: 0;
        font-size: 0.85rem;
        line-height: 1.5;
        color: var(--bme-ink);
    }

    .nudge-cta {
        flex: 0 0 auto;
        padding: 7px 16px;
        border-radius: 8px;
        background: var(--bme-dark-blue);
        color: #ffffff;
        font-size: 0.83rem;
        font-weight: 600;
        white-space: nowrap;
    }

    .nudge-cta:hover {
        background: var(--bme-darker-blue);
    }

    .bar {
        height: 6px;
        background: var(--bme-border);
        border-radius: 999px;
        overflow: hidden;
        margin-top: 10px;
    }

    .bar.sm {
        margin: 0;
        width: 120px;
    }

    .fill {
        height: 100%;
        background: var(--bme-green);
        border-radius: 999px;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.87rem;
    }

    th, td {
        text-align: left;
        padding: 0.65rem 0.7rem;
        border-bottom: 1px solid var(--bme-border);
        vertical-align: middle;
    }

    th {
        color: var(--bme-muted);
        font-weight: 600;
        font-size: 0.8rem;
        text-transform: uppercase;
        letter-spacing: 0.02em;
    }

    tbody tr:last-child td {
        border-bottom: none;
    }

    .num {
        text-align: center;
    }

    .strong {
        font-weight: 700;
        color: var(--bme-ink);
    }

    .pn {
        display: block;
        font-weight: 600;
        color: var(--bme-ink);
    }

    .nm {
        display: block;
        color: var(--bme-muted);
        font-size: 0.78rem;
    }

    .barcell {
        width: 140px;
    }

    .conf {
        font-size: 0.72rem;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        padding: 0.15rem 0.5rem;
        border-radius: 4px;
        font-weight: 700;
        background: var(--bme-surface-2);
        color: var(--bme-muted);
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

    .cov-summary {
        margin: 10px;
        font-size: 0.9rem;
        line-height: 1.5;
        color: var(--bme-ink);
    }

    .hint {
        color: var(--bme-muted);
        font-size: 0.8rem;
        line-height: 1.5;
        margin: 10px 0 10px 10px;
    }

    .hint a {
        color: var(--bme-dark-blue);
        text-decoration: underline;
    }

    .empty {
        color: var(--bme-muted);
        text-align: center;
        padding: 2rem 1.5rem;
    }

    @media (max-width: 640px) {
        .col-hide {
            display: none;
        }
    }
</style>
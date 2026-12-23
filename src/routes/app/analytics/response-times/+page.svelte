<script lang="ts">
    import { stackable } from '$lib/actions/stackable';
    import LineChart from "$lib/components/analytics/LineChart.svelte";
    import { RANGE_OPTIONS, fmtDur, type Bucket } from "$lib/response-stats";

    let { data } = $props();

    let rangeLabel = $derived(RANGE_OPTIONS.find((r) => r.key === data.range)?.label.toLowerCase() ?? '');
    let nothingYet = $derived(data.requests.n === 0 && data.enquiries.n === 0);

    const TONES = ['var(--cat-3)', 'var(--cat-1)', 'var(--cat-4)', 'var(--tile-red)'];

    function pct(n: number, total: number): number {
        return total > 0 ? Math.round((n / total) * 100) : 0;
    }

    function pctText(v: number | null): string {
        return v == null ? '\u2014' : `${v}%`;
    }

    function total(buckets: Bucket[]): number {
        return buckets.reduce((a, b) => a + b.count, 0);
    }

    let teamOpen = $derived(
        data.team.reduce((a: number, p: any) => a + p.openRequests + p.openEnquiries, 0) + (data.unassigned ? data.unassigned.openRequests + data.unassigned.openEnquiries : 0)
    );
    let unattributed = $derived(data.unattributedRequests + data.unattributedEnquiries);
</script>

<div class="rt-root">
    <div class="ranges" role="group" aria-label="Period">
        {#each RANGE_OPTIONS as r (r.key)}
            <a
                class="pill"
                class:active={data.range === r.key}
                href="?range={r.key}"
                data-sveltekit-noscroll
                data-sveltekit-keepfocus
                aria-current={data.range === r.key ? 'true' : undefined}
            >
                {r.label}
            </a>
        {/each}
    </div>

    <div class="stats">
        <div class="card stat">
            <span class="stat-label">Request resolution</span>
            <span class="stat-value">{fmtDur(data.requests.medianMs)}</span>
            <span class="stat-sub">
                {#if data.requests.n}
                    Median — avg{fmtDur(data.requests.avgMs)} — {data.requests.n} closed
                {:else}
                    No requests closed
                {/if}
            </span>
        </div>
        <div class="card stat">
            <span class="stat-label">Requests within {data.requestTargetHours}h</span>
            <span class="stat-value ok">{pctText(data.requests.withinPct)}</span>
            <span class="stat-sub">
                {#if data.requests.n}
                    {data.requests.withinN} of {data.requests.n} closed in time
                {:else}
                    &nbsp;
                {/if}
            </span>
        </div>
        <div class="card stat">
            <span class="stat-label">Enquiry reply</span>
            <span class="stat-value">{fmtDur(data.enquiries.medianMs)}</span>
            <span class="stat-sub">
                {#if data.enquiries.n}
                    Median — avg{fmtDur(data.enquiries.avgMs)} — {data.enquiries.n} replied
                {:else}
                    No enquiries replied
                {/if}
            </span>
        </div>
        <div class="card stat">
            <span class="stat-label">Enquiries within {data.enquiryTargetHours}h</span>
            <span class="stat-value ok">{pctText(data.enquiries.withinPct)}</span>
            <span class="stat-sub">
                {#if data.enquiries.n}
                    {data.enquiries.withinN} of {data.enquiries.n} replied in time
                {:else}
                    &nbsp;
                {/if}
            </span>
        </div>
    </div>

    {#if nothingYet}
        <div class="card empty">
            No requests were closed and no enquiries were replied to in this time period ({rangeLabel}).
        </div>
    {/if}

    <div class="grid2">
        {#each [{ title: 'Requests', buckets: data.requestBuckets }, { title: 'Enquiries', buckets: data.enquiryBuckets }] as g (g.title)}
            {@const sum = total(g.buckets)}
            <div class="card section">
                <h2>How quickly {g.title.toLowerCase()} were handled</h2>
                {#if sum === 0}
                    <p class="hint">Nothing handled in this period.</p>
                {:else}
                    <div class="split" role="img" aria-label={g.buckets.map((b) => `${b.label}: ${b.count}`).join(', ')}>
                        {#each g.buckets as b, i (b.label)}
                            <div class="seg" style="width: {(b.count / sum) * 100}%; background: {TONES[i]}"></div>
                        {/each}
                    </div>
                    <ul class="legend">
                        {#each g.buckets as b, i (b.label)}
                            <li>
                                <i class="sw" style="background: {TONES[i]}"></i>
                                {b.label} — <strong>{b.count}</strong> ({pct(b.count, sum)}%)
                            </li>
                        {/each}
                    </ul>
                {/if}
            </div>
        {/each}
    </div>

    <div class="card section">
        <h2>Weekly trend</h2>
        <p class="hint top">Median time to close a request or reply an enquiry, in weekday hours, by the week it was completed. Weeks with nothing completed show 0.</p>
        {#if data.trendHasData}
            <LineChart 
                data={data.trend}
                series={[{ label: 'Requests (hours)' }, { label: 'Enquiries (hours)' }]}
                caption="Median response time per week, last 13 weeks"
            />
        {:else}
            <p class="hint">Nothing was completed in the last 13 weeks.</p>
        {/if}
    </div>

    <div class="card section">
        <h2>Team scorecard</h2>
        <p class="hint top">Closed and replied items are credited to the person who closed or replied, for {rangeLabel}. "Open" and "Overdue" show what is assigned to each person right now.</p>
        <div class="tablewrap">
            <table use:stackable={{ layout: 'grid' }}>
                <thead>
                    <tr class="groups">
                        <th></th>
                        <th class="grp" colspan="3">Requests closed</th>
                        <th class="grp" colspan="3">Enquiries replied</th>
                        <th class="grp" colspan="2">Right now</th>
                    </tr>
                    <tr>
                        <th class="name">Staff</th>
                        <th>Closed</th>
                        <th>Median</th>
                        <th>In time</th>
                        <th>Replied</th>
                        <th>Median</th>
                        <th>In time</th>
                        <th>Open</th>
                        <th>Overdue</th>
                    </tr>
                </thead>
                <tbody>
                    {#each data.team as p (p.id)}
                        <tr class:me={p.id === data.meId}>
                            <td class="name">{p.name}{#if p.id === data.meId}<span class="you">yoy</span>{/if}</td>
                            <td>{p.requests.n || '\u2014'}</td>
                            <td>{fmtDur(p.requests.medianMs)}</td>
                            <td>{pctText(p.requests.withinPct)}</td>
                            <td>{p.enquiries.n || '\u2014'}</td>
                            <td>{fmtDur(p.enquiries.medianMs)}</td>
                            <td>{pctText(p.enquiries.withinPct)}</td>
                            <td>{p.openRequests + p.openEnquiries || '\u2014'}</td>
                            <td class:late={p.overdueNow > 0}>{p.overdueNow || '\u2014'}</td>
                        </tr>
                    {:else}
                        <tr><td class="none" colspan="9">No staff accounts yet.</td></tr>
                    {/each}
                    {#if data.unassigned}
                        <tr class="unassigned">
                            <td class="name">Unassigned</td>
                            <td>&mdash;</td>
                            <td>&mdash;</td>
                            <td>&mdash;</td>
                            <td>&mdash;</td>
                            <td>&mdash;</td>
                            <td>&mdash;</td>
                            <td>{data.unassigned.openRequests + data.unassigned.openEnquiries || '\u2014'}</td>
                            <td class:late={data.unassigned.overdueNow > 0}>{data.unassigned.overdueNow || '\u2014'}</td>
                        </tr>
                    {/if}
                </tbody>
            </table>
        </div>
        <ul class="notes">
            <li>"In time" means closed within {data.requestTargetHours}h, (requests, the SLA warning level) or replied within {data.enquiryTargetHours}h (enquiries, the reminder setting).</li>
            <li>Saturdays and Sundays are not counted, public holidays are counted.</li>
            <li>"Overdue" is a request past {data.requestOverdueHours}h or an enquiry past {data.enquiryTargetHours}h without a reply.</li>
            {#if unattributed > 0}
                <li>{unattributed} item{unattributed === 1 ? '' : 's'} in this period {unattributed === 1 ? 'has' : 'have'} no recorded staff member and {unattributed === 0 ? 'is' : 'are'} only counted in the totals above.</li>
            {/if}
        </ul>
    </div>
</div>

<style>
	.rt-root {
		--cat-1: #2a78d6;
		--cat-2: #eb6834;
		--cat-3: #1baf7a;
		--cat-4: #eda100;
		--tile-red: #e34948;
		--line-1: #2a78d6;
		--line-2: #eb6834;
	}

	:global(:root[data-theme='dark']) .rt-root {
		--cat-1: #3987e5;
		--cat-2: #d95926;
		--cat-3: #199e70;
		--cat-4: #c98500;
		--tile-red: #e66767;
		--line-1: #3987e5;
		--line-2: #d95926;
	}

	h2 {
		margin-top: 5px;
	}

	.ranges {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 0 0 14px;
	}

	.pill {
		display: inline-flex;
		align-items: center;
		height: 30px;
		padding: 0 14px;
		border-radius: 999px;
		border: 1px solid var(--bme-border);
		background: var(--bme-surface);
		color: var(--bme-ink);
		font-size: 13px;
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
	}

	.pill:hover {
		border-color: var(--bme-dark-blue);
	}

	.pill.active {
		background: var(--bme-dark-blue);
		border-color: var(--bme-dark-blue);
		color: #fff;
	}

	.empty {
		padding: 28px;
		margin-bottom: 14px;
		text-align: center;
		color: var(--bme-muted);
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 14px;
		margin-bottom: 18px;
	}

	.stat {
		padding: 16px 18px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.stat-label {
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.02em;
		color: var(--bme-muted);
		font-weight: 600;
	}

	.stat-value {
		font-size: 30px;
		font-weight: 700;
		color: var(--bme-ink);
		line-height: 1.1;
	}

	.stat-value.ok {
		color: #1baf7a;
	}

	:global(:root[data-theme='dark']) .stat-value.ok {
		color: #199e70;
	}

	.stat-sub {
		font-size: 12px;
		color: var(--bme-muted);
	}

	.section {
		padding: 18px 20px;
		margin: 0 0 4px;
		color: var(--bme-ink);
	}

	.grid2 {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		margin: 0 0 4px;
		gap: 5px;
	}

	.grid2 .section {
		margin-bottom: 0;
	}

	.hint {
		margin: 10px 0 0;
		font-size: 13px;
		color: var(--bme-muted);
	}

	.hint.top {
		margin: 0 0 12px;
	}

	.split {
		display: flex;
		height: 22px;
		width: 100%;
		border-radius: 6px;
		overflow: hidden;
		background: var(--bme-border);
		margin: 10px 0 12px;
	}

	.seg {
		height: 100%;
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 18px;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 13px;
		color: var(--bme-muted);
	}

	.legend strong {
		color: var(--bme-ink);
	}

	.sw {
		display: inline-block;
		width: 11px;
		height: 11px;
		border-radius: 3px;
		margin-right: 6px;
		vertical-align: middle;
	}

	.tablewrap {
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
	}

	table {
		width: 100%;
		min-width: 640px;
		border-collapse: collapse;
		font-size: 14px;
		font-variant-numeric: tabular-nums;
	}

	th,
	td {
		padding: 9px 10px;
		text-align: center;
		white-space: nowrap;
	}

	th {
		font-size: 12px;
		font-weight: 600;
		color: var(--bme-muted);
		text-transform: uppercase;
		letter-spacing: 0.02em;
		border-bottom: 1px solid var(--bme-border);
	}

	tr.groups th {
		border-bottom: 0;
		padding-bottom: 10px;
        text-align: center;
	}

	th.grp {
		text-align: center;
		color: var(--bme-ink);
		text-transform: none;
		letter-spacing: 0;
		font-size: 12.5px;
	}

	td.name {
		text-align: left;
	}

	tbody td {
		border-top: 1px solid var(--bme-border);
		color: var(--bme-ink);
	}

	td.name {
		font-weight: 600;
	}

	tr.me td {
		background: color-mix(in srgb, var(--bme-dark-blue) 6%, var(--bme-surface));
	}

	.you {
		margin-left: 8px;
		padding: 1px 7px;
		border-radius: 999px;
		font-size: 11px;
		font-weight: 600;
		color: var(--bme-dark-blue);
		background: color-mix(in srgb, var(--bme-dark-blue) 12%, transparent);
	}

	tr.unassigned td {
		color: var(--bme-muted);
		font-style: italic;
	}

	td.late {
		color: var(--tile-red);
		font-weight: 700;
	}

	td.none {
		text-align: center;
		color: var(--bme-muted);
	}

	.notes {
		margin: 12px 0 0;
		padding-left: 18px;
		font-size: 12.5px;
		color: var(--bme-muted);
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	@media (max-width: 860px) {
		.grid2 {
			grid-template-columns: 1fr;
		}
	}

	@media (max-width: 480px) {
		.stats {
			grid-template-columns: repeat(2, 1fr);
			gap: 6px;
		}

		.stat {
			padding: 10px 7px;
		}

		.stat-label {
			font-size: 9.5px;
			letter-spacing: 0;
		}

		.stat-value {
			font-size: 18px;
		}

		.stat-sub {
			font-size: 10px;
		}

		.section {
			padding: 14px 12px;
		}
	}

    @media (max-width: 768px) {
        .pill {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-height: 40px;
        }
    }
</style>
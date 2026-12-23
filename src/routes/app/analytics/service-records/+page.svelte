<script lang="ts">
	import { stackable } from '$lib/actions/stackable';
	import { Plus } from '@lucide/svelte';
	import { invalidateAll } from '$app/navigation';
	import { addToast } from '$lib/stores/toast';
	import Modal from '$lib/components/admin/Modal.svelte';
	import SearchFilter from '$lib/components/SearchFilter.svelte';
	import { emptyFilters, matches } from '$lib/filters';

	let { data } = $props();

	let filters = $state(emptyFilters());
	let adding = $state(false);
	let saving = $state(false);
	let isDeveloper = $derived(data.profile?.role === 'developer');

	let projectId = $state('');
	let boilerId = $state('');
	let partId = $state('');
	let servicedOn = $state(new Date().toISOString().slice(0, 10));
	let action = $state<'replaced' | 'repaired' | 'inspected' | 'installed'>('replaced');
	let quantity = $state(1);
	let failureReason = $state('');
	let premature = $state(false);
	let notes = $state('');

	const filtered = $derived(
		data.records.filter((r: any) =>
			matches(filters, {
				search: [r.project_label, r.boiler_label, r.part_label, r.part_name, r.notes],
				date: r.serviced_on ? `${r.serviced_on}T00:00:00` : null
			})
		)
	);

	const canSave = $derived(!!projectId && !!boilerId && !!partId && !!servicedOn && !saving);

	const projectBoilerIds = $derived<string[]>(projectId ? (data.projectBoilers[projectId] ?? []) : []);
	const boilerOptions = $derived(
		projectBoilerIds.length
			? data.boilers.filter((b: any) => projectBoilerIds.includes(b.id))
			: data.boilers
	);
	const partOptions = $derived(boilerId ? data.parts.filter((p: any) => p.boiler_id === boilerId) : []);

	function onProjectChange() {
		boilerId = projectBoilerIds.length === 1 ? projectBoilerIds[0] : '';
		partId = '';
	}

	function onBoilerChange() {
		if (!partOptions.some((p: any) => p.id === partId)) partId = '';
	}

	const lifeMonths = (d: number | null) => (d == null ? '\u2014' : (d / 30.44).toFixed(1));
	const reasonLabel = (r: string | null) => (r ? r.replace(/_/g, ' ') : '\u2014');

	const when = (d: string) =>
		new Date(`${d}T00:00:00`).toLocaleDateString('en-MY', {
			year: 'numeric',
			month: 'short',
			day: 'numeric'
		});

	function resetForm() {
		projectId = '';
		boilerId = '';
		partId = '';
		servicedOn = new Date().toISOString().slice(0, 10);
		action = 'replaced';
		quantity = 1;
		failureReason = '';
		premature = false;
		notes = '';
	}

	function openModal() {
		adding = true;
	}

	function closeModal() {
		adding = false;
		resetForm();
	}

	async function save() {
		if (!canSave || isDeveloper) return;
		saving = true;

		const { error } = await data.supabase.from('service_records').insert({
			project_id: projectId,
			boiler_id: boilerId,
			part_id: partId,
			serviced_on: servicedOn,
			action,
			quantity,
			failure_reason: failureReason || null,
			premature,
			notes: notes.trim() || null,
			recorded_by: data.profile?.id ?? null
		});

		saving = false;
		if (error) {
			addToast(`Could not save record: ${error.message}`, 'error');
			return;
		}
		closeModal();
		await invalidateAll();
		addToast('Service record saved successfully.');
	}
</script>

<p class="intro">
	Log every part that was actually replaced, repaired, or inspected on a customer's boiler. Each
	replacement teaches the system how long that part really lasts, which makes the replacement
	predictions on the Demand Forecasts page more accurate.
</p>

<SearchFilter
	bind:filters
	showStatus={false}
	showRegion={false}
	placeholder="Search by project, boiler, part, or notes..."
/>

<button class="btn-primary add-btn" onclick={openModal} disabled={isDeveloper}>
	<Plus size={16} />
	Add Record
</button>

{#if data.records.length === 0}
	<div class="card empty">
		No service records yet. Add the first one to start measuring true part life.
	</div>
{:else if filtered.length === 0}
	<div class="card empty">No records matched your filters.</div>
{:else}
	<div class="card table-wrap">
		<table use:stackable={{ title: 3 }}>
			<thead>
				<tr>
					<th>Date</th><th>Project</th><th>Boiler</th><th>Part</th><th>Action</th><th class="num"
						>Qty</th
					><th>Reason</th>
				</tr>
			</thead>
			<tbody>
				{#each filtered as r (r.id)}
					<tr class:premature={r.premature}>
						<td>{when(r.serviced_on)}</td>
						<td class="mono">{r.project_label}</td>
						<td class="mono">{r.boiler_label}</td>
						<td>
							<span class="pn">{r.part_label}</span>
							<span class="nm">{r.part_name}</span>
						</td>
						<td><span class="act {r.action}">{r.action}</span></td>
						<td class="num">{r.quantity}</td>
						<td class="muted">
							{(r.failure_reason ?? '—').replace('_', ' ')}
							{#if r.premature}<span class="prem">premature</span>{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<h2 class="sec">Measured part life</h2>
<p class="intro">
	How long each part lasts between replacements, worked out from the records above. Premature failures
	are left out of the life figures.
</p>
{#if data.life.length === 0}
	<div class="card empty">No replacements recorded yet.</div>
{:else}
	<div class="card table-wrap">
		<table use:stackable={{ layout: 'grid' }}>
			<thead>
				<tr>
					<th>Part</th>
					<th class="num">Records</th>
					<th class="num">Intervals</th>
					<th class="num">Typical life</th>
					<th class="num range-col">Usual range</th>
					<th>Main reason</th>
					<th class="num">Premature</th>
				</tr>
			</thead>
			<tbody>
				{#each data.life as l (l.class_key)}
					<tr>
						<td>
							<span class="pn">{l.part_number && l.part_number !== '-' ? l.part_number : '\u2014'}</span>
							<span class="nm">{l.name}</span>
						</td>
						<td class="num">{l.records}</td>
						<td class="num" class:thin={l.intervals < 2}>{l.intervals}</td>
						<td class="num strong">
							{l.median_days == null ? '\u2014' : `${lifeMonths(l.median_days)} mo`}
						</td>
						<td class="num muted range-col">
							{l.p25_days == null ? '\u2014' : `${lifeMonths(l.p25_days)}-${lifeMonths(l.p75_days)} mo`}
						</td>
						<td class="muted">{reasonLabel(l.top_failure_reason)}</td>
						<td class="num" class:prem-n={l.premature_records > 0}>{l.premature_records}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="hint">
			A part needs at least two replacements on the same boiler before it has an interval. Two or more
			intervals are needed before it is used for predictions.
		</p>
	</div>
{/if}

{#if adding && !isDeveloper}
	<Modal title="Add service record" onclose={closeModal}>
		<div class="adm-form">
			<label>
				<span>Project</span>
				<select bind:value={projectId} onchange={onProjectChange}>
					<option value="">Select a project...</option>
					{#each data.projects as p (p.id)}
						<option value={p.id}>{p.label} - {p.sub}</option>
					{/each}
				</select>
			</label>

			<label>
				<span>Boiler</span>
				<select bind:value={boilerId} onchange={onBoilerChange} disabled={projectBoilerIds.length === 1}>
					<option value="">Select a boiler...</option>
					{#each boilerOptions as b (b.id)}
						<option value={b.id}>{b.label} - {b.sub}</option>
					{/each}
				</select>
			</label>

			<label class="full">
				<span>Part</span>
				<select bind:value={partId} disabled={!boilerId}>
					<option value="">{boilerId ? 'Select a part...' : 'Choose the project and boiler first'}</option>
					{#each partOptions as p (p.id)}
						<option value={p.id}>{p.label} - {p.sub}</option>
					{/each}
				</select>
			</label>

			<label>
				<span>Date serviced</span>
				<input type="date" bind:value={servicedOn} max={new Date().toISOString().slice(0, 10)} />
			</label>

			<label>
				<span>Actions</span>
				<select bind:value={action}>
					<option value="replaced">Replaced</option>
					<option value="installed">Installed</option>
					<option value="repaired">Repaired</option>
					<option value="inspected">Inspected</option>
				</select>
			</label>

			<label>
				<span>Quantity</span>
				<input type="number" min="1" step="1" bind:value={quantity} />
			</label>

			<label>
				<span>Failure reason</span>
				<select bind:value={failureReason}>
					<option value="">Not recorded</option>
					<option value="wear">Normal wear</option>
					<option value="corrosion">Corrosion</option>
					<option value="thermal_fatigue">Thermal fatigue</option>
					<option value="blockage">Blockage</option>
					<option value="mechanical_damage">Mechanical damage</option>
					<option value="scheduled">Scheduled maintenance</option>
					<option value="other">Other</option>
				</select>
			</label>

			<label class="full">
				<span>Notes</span>
				<input type="text" bind:value={notes} placeholder="Optional" />
			</label>

			<label class="chk full">
				<input type="checkbox" bind:checked={premature} />
				<span>
					Premature failure
					<small
						>Exclude from service-life averages - it describes an incident, not a lifespan.</small
					>
				</span>
			</label>

			<div class="adm-form-actions">
				<button class="btn-ghost" onclick={closeModal}>Cancel</button>
				<button class="btn-primary" disabled={!canSave} onclick={save}>
					{saving ? 'Saving...' : 'Save record'}
				</button>
			</div>
		</div>
	</Modal>
{/if}

<style>
	.btn-primary,
	.btn-ghost {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.intro {
		color: var(--bme-muted, #6b7280);
		font-size: 0.85rem;
		margin: 0 0 1rem;
	}

	.add-btn {
		display: flex;
		justify-self: end;
		margin: 10px 0;
	}

	.add-btn:disabled {
		background-color: var(--bme-dark-blue);
		opacity: 0.55;
		cursor: default;
	}

	.adm-form .chk {
		display: flex;
		flex-direction: row !important;
		align-items: flex-start;
		gap: 0.5rem !important;
	}
	.adm-form .chk input {
		display: inline-block;
		width: auto;
		margin-top: 5px;
	}
	.adm-form .chk small {
		display: block;
		color: var(--bme-muted, #6b7280);
		font-size: 0.75rem;
	}

	.table-wrap {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.87rem;
	}

	th,
	td {
		text-align: left;
		padding: 0.5rem 0.6rem;
		border-bottom: 1px solid var(--bme-border, #e5e7eb);
		vertical-align: middle;
		white-space: nowrap;
	}

	th {
		color: var(--bme-muted);
		font-weight: 600;
	}
	.num {
		text-align: right;
	}
	.muted {
		color: var(--bme-muted, #6b7280);
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.82rem;
	}
	.pn {
		display: block;
		font-weight: 600;
	}
	.nm {
		display: block;
		color: var(--bme-muted, #6b7280);
		font-size: 0.78rem;
		white-space: normal;
	}

	.act {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		padding: 0.1rem 0.4rem;
		border-radius: 4px;
		background: #f3f4f6;
		color: #4b5563;
		font-weight: 600;
	}

	.act.replaced,
	.act.installed {
		background: #e8f2e0;
		color: #3f6212;
	}
	.act.repaired {
		background: #fef3c7;
		color: #92400e;
	}

	:root[data-theme='dark'] .act {
		background: var(--bme-surface-2);
		color: var(--bme-muted);
	}

	:root[data-theme='dark'] .act.replaced,
	:root[data-theme='dark'] .act.installed {
		background: #1e3212;
		color: #9adf6c;
	}

	:root[data-theme='dark'] .act.repaired {
		background: #3a2f0f;
		color: #ffcc66;
	}

	tr.premature {
		background: #fef6f6;
	}

	:root[data-theme='dark'] tr.premature {
		background: #2a1614;
	}

	.prem {
		margin-left: 0.35rem;
		font-size: 0.7rem;
		color: #9b1c1c;
		font-weight: 600;
	}

	:root[data-theme='dark'] .prem {
		color: #ff9d8f;
	}

	.empty {
		text-align: center;
		color: var(--bme-muted, #6b7280);
		padding: 1.75rem;
	}

	.sec {
		font-size: 1rem;
		color: var(--bme-dark-blue);
		margin: 1.75rem 0 0.35rem;
	}

	.strong {
		font-weight: 700;
		color: var(--bme-ink);
	}

	.thin {
		color: #b45309;
		font-weight: 600;
	}

	:root[data-theme='dark'] .thin {
		color: #ffcc66;
	}

	.prem-n {
		color: #9b1c1c;
		font-weight: 600;
	}

	:root[data-theme='dark'] .prem-n {
		color: #ff9d8f;
	}

	.hint {
		color: var(--bme-muted);
		font-size: 0.78rem;
		line-height: 1.5;
		margin: 10px 0.6rem 0.4rem;
	}

	@media (max-width: 640px) {
		.range-col {
			display: none;
		}
	}

	@media (max-width: 560px) {
		.add-btn {
			justify-content: center;
		}
	}
</style>
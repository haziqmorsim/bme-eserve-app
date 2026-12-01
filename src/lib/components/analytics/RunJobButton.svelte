<script lang="ts">
	import { RefreshCw } from '@lucide/svelte';
	import { invalidateAll } from '$app/navigation';
	import { addToast } from '$lib/stores/toast';
	import { runJob } from '$lib/jobs-client';

	let {
		type,
		label,
		doneMessage = 'Run finished. The page has been refreshed.',
		disabled = false,
		disabledReason = '',
		busyInitially = false
	}: {
		type: string;
		label: string;
		doneMessage?: string;
		disabled?: boolean;
		/** Shown as the tooltip while the button is disabled, so people know why. */
		disabledReason?: string;
		busyInitially?: boolean;
	} = $props();

	let busy = $state(false);
	let showBusy = $derived(busy || busyInitially);

	async function start() {
		if (busy || disabled) return;
		busy = true;
		try {
			const job = await runJob(type, {
				onQueued: (_id, existing) =>
					addToast(
						existing
							? 'This run is already in the queue. Waiting for it to finish...'
							: 'Queued. This usually takes under a minute...'
					)
			});

			if (!job) {
				addToast('Still running. Refresh this page in a few minutes to see the results.');
			} else if (job.status === 'succeeded') {
				await invalidateAll();
				addToast(job.result?.skipped ? 'Another run was already in progress.' : doneMessage);
			} else {
				addToast(`Run failed: ${job.error ?? 'unknown error'}`, 'error', 8000);
			}
		} catch (e) {
			addToast((e as Error).message, 'error');
		} finally {
			busy = false;
		}
	}
</script>

<button
	class="btn-ghost run-btn"
	onclick={start}
	disabled={disabled || showBusy}
	title={disabled && disabledReason ? disabledReason : label}
>
	<span class="ic" class:spin={showBusy}><RefreshCw size={15} /></span>
	{showBusy ? 'Running...' : label}
</button>

<style>
	.run-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
		font-size: 0.85rem;
	}

	.run-btn:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.ic {
		display: inline-flex;
	}

	.spin {
		animation: spin 1s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}
</style>
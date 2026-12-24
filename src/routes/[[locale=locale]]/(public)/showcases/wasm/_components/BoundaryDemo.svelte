<script lang="ts">
/**
 * The boundary tax, made visible — the deliberate counter-example (boundary-bench.ts).
 * Each run owns a worker, so leaving the page ends the run by terminating it.
 */
import { onMount } from 'svelte';
import { Button } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { formatMs } from '#lib/wasm/bench.ts';
import type { BoundaryLane, BoundaryLaneReport } from '#lib/wasm/boundary-bench.ts';
import type { BoundaryRequest, BoundaryResponse } from '#lib/wasm/kernel-bench.worker.ts';

const LABELS: Record<BoundaryLane, () => string> = {
	js: m.showcase_wasm_boundary_lane_js,
	copied: m.showcase_wasm_boundary_lane_copied,
	resident: m.showcase_wasm_boundary_lane_resident,
};

let running = $state(false);
let error = $state<string | null>(null);
let lanes = $state.raw<BoundaryLaneReport[] | null>(null);
let worker: Worker | null = null;

// SSR must stay neutral: the unsupported verdict only renders after mount,
// from the client's own capability check.
let mounted = $state(false);
onMount(() => {
	mounted = true;
	return () => {
		mounted = false;
		worker?.terminate();
	};
});
const supported = typeof WebAssembly === 'object';
const maxMedian = $derived(lanes ? Math.max(...lanes.map((l) => l.median)) : 0);
const checksumsMatch = $derived(lanes !== null && new Set(lanes.map((l) => l.checksum)).size === 1);

function compare(active: Worker): Promise<BoundaryLaneReport[]> {
	return new Promise((resolve, reject) => {
		active.onmessage = ({ data }: MessageEvent<BoundaryResponse>) =>
			data.type === 'error' ? reject(new Error(data.error)) : resolve(data.lanes);
		active.onerror = (event) => reject(new Error(event.message || 'Worker failed'));
		active.postMessage({ id: 0, boundary: true } satisfies BoundaryRequest);
	});
}

async function run() {
	if (running) return;
	running = true;
	error = null;
	lanes = null;

	try {
		const { default: BenchWorker } = await import('#lib/wasm/kernel-bench.worker.ts?worker');
		if (!mounted) return;
		worker = new BenchWorker();
		lanes = await compare(worker);
	} catch (err) {
		error = err instanceof Error ? err.message : String(err);
	} finally {
		worker?.terminate();
		worker = null;
		running = false;
	}
}
</script>

<div class="demo">
	{#if !mounted}
		<p class="note">{m.showcase_wasm_lab_loading()}</p>
	{:else if !supported}
		<p class="note">{m.showcase_wasm_lab_unsupported()}</p>
	{:else}
		<Button variant="outline" onclick={run} disabled={running}>
			{m.showcase_wasm_boundary_run()}
		</Button>

		{#if error}
			<p class="error-text">{error}</p>
		{/if}

		{#if lanes}
			<div class="lanes">
				{#each lanes as lane (lane.key)}
					<div class="lane">
						<div class="lane-head">
							<span class="lane-label">{LABELS[lane.key]()}</span>
							<span class="lane-value">{formatMs(lane.median)} ms</span>
						</div>
						<div class="bar-track">
							<div
								class="bar"
								class:is-loser={lane.median === maxMedian}
								style="width: {maxMedian > 0 ? Math.max((lane.median / maxMedian) * 100, 2) : 0}%"
							></div>
						</div>
					</div>
				{/each}
			</div>

			<p class="verdict" class:bad={!checksumsMatch}>
				{#if checksumsMatch}
					{m.showcase_wasm_boundary_checksums()}
					{m.showcase_wasm_boundary_verdict({
						js: formatMs(lanes[0].median),
						copied: formatMs(lanes[1].median),
						resident: formatMs(lanes[2].median),
					})}
				{:else}
					{m.showcase_wasm_boundary_checksum_bad()}
				{/if}
			</p>
		{/if}
	{/if}
</div>

<style>
	.demo {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		align-items: flex-start;
	}

	.note,
	.error-text {
		margin: 0;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}

	.error-text {
		color: var(--color-error);
	}

	.lanes {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		width: 100%;
		max-width: 34rem;
	}

	.lane {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.lane-head {
		display: flex;
		justify-content: space-between;
		gap: var(--spacing-3);
	}

	.lane-label {
		font-size: var(--text-fluid-sm);
	}

	.lane-value {
		font-family: ui-monospace, monospace;
		font-size: var(--text-fluid-sm);
	}

	.bar-track {
		height: 0.5rem;
		border-radius: var(--radius-full);
		background: color-mix(in srgb, var(--color-border) 50%, transparent);
		overflow: hidden;
	}

	.bar {
		height: 100%;
		border-radius: var(--radius-full);
		background: var(--color-primary);
		transition: width var(--duration-normal);
	}

	.bar.is-loser {
		background: var(--color-error);
	}

	.verdict {
		margin: 0;
		font-size: var(--text-fluid-sm);
		line-height: 1.6;
		color: var(--color-muted);
	}

	.verdict.bad {
		color: var(--color-error);
	}
</style>

<script lang="ts">
import RaptorBadge from './RaptorBadge.svelte';

/** Decoration: whoever shows it also says the same in text. */
let { done, total }: { done: number; total: number } = $props();

const GAP = 3;
const segment = $derived(100 / total - GAP);
</script>

<svg viewBox="0 0 120 120" aria-hidden="true" class="setup-ring" class:complete={done === total}>
	{#each { length: total }, index (index)}
		<circle
			cx="60"
			cy="60"
			r="54"
			pathLength="100"
			class="arc"
			class:filled={index < done}
			stroke-dasharray="{segment} {100 - segment}"
			stroke-dashoffset={-index * (100 / total) - GAP / 2}
		/>
	{/each}
	<RaptorBadge earned={done === total} />
</svg>

<style>
	.setup-ring {
		width: 7.5rem;
		height: 7.5rem;
		flex-shrink: 0;
	}

	.arc {
		fill: none;
		stroke: color-mix(in srgb, var(--color-muted) 35%, transparent);
		stroke-width: 7;
		stroke-linecap: round;
		transform: rotate(-90deg);
		transform-origin: center;
		transition: stroke var(--duration-slower) var(--ease-out);
	}

	.arc.filled {
		stroke: var(--color-primary);
	}

	@media (prefers-reduced-motion: reduce) {
		.arc {
			transition: none;
		}
	}
</style>

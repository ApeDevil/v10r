<script lang="ts">
import { MAX_STARS } from '#lib/tribe/rating.ts';

let { stars }: { stars: number } = $props();
const steps = Array.from({ length: MAX_STARS }, (_, index) => index);
</script>

{#snippet row()}
	{#each steps as step (step)}<span class="i-lucide-star star"></span>{/each}
{/snippet}

<span class="stars" aria-hidden="true">
	{@render row()}
	<span class="reached" style:width="{(stars / MAX_STARS) * 100}%">{@render row()}</span>
</span>

<style>
	.stars {
		position: relative;
		display: inline-flex;
		flex-shrink: 0;
		color: var(--color-border);
	}

	.reached {
		position: absolute;
		inset: 0 auto 0 0;
		display: flex;
		overflow: hidden;
		color: var(--color-warning);
	}

	.star {
		flex-shrink: 0;
		width: 1.125rem;
		height: 1.125rem;
	}
</style>

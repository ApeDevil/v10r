<script lang="ts">
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import type { ActionControl } from './action-controls.ts';

interface Props extends SeedControlProps {
	controls: ActionControl<SeedControlProps>[];
}

let { controls, seed, opening, refresh }: Props = $props();
</script>

{#if controls.length > 0}
	<div class="seed-controls">
		{#each controls as { action, Control } (action)}
			<div data-tribe-action={action}><Control {seed} {opening} {refresh} /></div>
		{/each}
	</div>
{/if}

<style>
	.seed-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--spacing-3) var(--spacing-5);
	}
</style>

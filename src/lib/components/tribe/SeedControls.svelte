<script lang="ts">
import type { SeedControlProps } from '#lib/tribe/action-control.ts';
import type { ActionControl } from './action-controls.ts';

interface Props extends SeedControlProps {
	controls: ActionControl<SeedControlProps>[];
}

let { controls, seed, actions, opening, refresh }: Props = $props();
</script>

{#if controls.length > 0}
	<div class="seed-controls">
		{#each controls as { action, Control } (action)}
			<div data-tribe-action={action}><Control {seed} {actions} {opening} {refresh} /></div>
		{/each}
	</div>
{/if}

<style>
	.seed-controls {
		display: grid;
		gap: var(--spacing-4);
	}
</style>

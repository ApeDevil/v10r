<script lang="ts">
import type { CustomizationPreset } from '#lib/3d/customization.ts';
import { TagSelectable } from '#lib/components/primitives/index.ts';

interface Props {
	presets: CustomizationPreset[];
	activeId?: string;
	onselect: (preset: CustomizationPreset) => void;
}

let { presets, activeId, onselect }: Props = $props();
</script>

<div class="preset-bar" role="group" aria-label="Presets">
	{#each presets as preset (preset.id)}
		<TagSelectable
			class="shrink-0"
			label={preset.label}
			bind:pressed={() => activeId === preset.id, () => onselect(preset)}
		/>
	{/each}
</div>

<style>
	.preset-bar {
		display: flex;
		gap: var(--spacing-2);
		overflow-x: auto;
		scrollbar-width: none;
		padding: var(--spacing-1) 0;
	}

	.preset-bar::-webkit-scrollbar {
		display: none;
	}

</style>

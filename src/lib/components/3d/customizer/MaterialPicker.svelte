<script lang="ts">
import type { MaterialGroup } from '#lib/3d/customization.ts';
import { SwatchPicker } from '#lib/components/primitives/swatch-picker/index.ts';

interface Props {
	group: MaterialGroup;
	selectedId: string;
	disabledIds?: Set<string>;
	onselect: (optionId: string) => void;
}

let { group, selectedId, disabledIds, onselect }: Props = $props();

const swatches = $derived(
	group.options.map((option) => ({
		value: option.id,
		label: option.label,
		color: option.color,
		disabled: disabledIds?.has(option.id) ?? false,
	})),
);
</script>

<fieldset class="material-picker">
	<legend class="picker-label">{group.label}</legend>
	<SwatchPicker
		{swatches}
		aria-label={group.label}
		bind:value={() => selectedId, (optionId) => onselect(optionId)}
	/>
</fieldset>

<style>
	.material-picker {
		border: none;
		padding: 0;
		margin: 0;
	}

	.picker-label {
		font-size: var(--text-fluid-sm);
		font-weight: 500;
		color: var(--color-fg);
		margin-bottom: var(--spacing-2);
	}
</style>

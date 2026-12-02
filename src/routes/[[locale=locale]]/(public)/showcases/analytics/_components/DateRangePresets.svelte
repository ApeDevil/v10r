<script lang="ts">
import { ToggleGroup } from '#lib/components/primitives/index.ts';
import { createUrlState } from '#lib/state/url-state.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
import { rangeParams } from '../range-params';

interface Props {
	defaultRange?: '7' | '30' | '90';
	class?: string;
}

let { defaultRange = '30', class: className }: Props = $props();

const presets = [
	{ label: '7d', value: '7' },
	{ label: '30d', value: '30' },
	{ label: '90d', value: '90' },
] as const;

// The range is data the page's load reads, so a pick navigates and the load re-runs. The
// fallback must equal the one the load parses with — `defaultRange` is that value.
// svelte-ignore state_referenced_locally
const rangeUrl = createUrlState(rangeParams(defaultRange), { write: 'navigate' });
const activeRange = $derived(rangeUrl.values.range);

type Preset = (typeof presets)[number]['value'];

function isPreset(value: string): value is Preset {
	return presets.some((preset) => preset.value === value);
}

function selectRange(value: Preset) {
	rangeUrl.set({ range: value });
}
</script>

<!-- The ToggleGroup items are single-choice radios (role=radio, aria-checked, arrow keys); the
     wrapper names the set. -->
<div class={cn('range-presets', className)} role="group" aria-label="Date range">
	<ToggleGroup
		items={presets.map((preset) => ({ value: preset.value, label: preset.label }))}
		bind:value={() => activeRange, (v) => { if (isPreset(v)) selectRange(v); }}
	/>
</div>

<style>
	/* ToggleGroup restyled as separate rounded chips. */
	.range-presets :global(.toggle-group) {
		gap: var(--spacing-2);
	}

	.range-presets :global(.toggle-group .toggle-group-item) {
		height: auto;
		padding: var(--spacing-1) var(--spacing-4);
		font-size: var(--text-fluid-sm);
		font-weight: 500;
		color: var(--color-muted);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-full);
		background: transparent;
		cursor: pointer;
		transition: color var(--duration-fast), background var(--duration-fast),
			border-color var(--duration-fast);
	}

	.range-presets :global(.toggle-group .toggle-group-item[data-state='off']:hover) {
		color: var(--color-fg);
		border-color: var(--color-fg);
		background: transparent;
	}

	.range-presets :global(.toggle-group .toggle-group-item[data-state='on']) {
		color: var(--color-on-primary-container);
		background: var(--color-primary);
		border-color: var(--color-primary);
	}

	.range-presets :global(.toggle-group .toggle-group-item:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		box-shadow: none;
	}
</style>

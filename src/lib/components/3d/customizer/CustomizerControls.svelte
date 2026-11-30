<script lang="ts">
import type { CustomizationConfig, CustomizationPreset, CustomizationState } from '#lib/3d/customization.ts';
import { checkConflicts } from '#lib/3d/customization.ts';
import { Button, IconButton } from '#lib/components/primitives/index.ts';
import AccessoryPicker from './AccessoryPicker.svelte';
import MaterialPicker from './MaterialPicker.svelte';
import MorphTargetSliders from './MorphTargetSliders.svelte';
import PartToggleList from './PartToggleList.svelte';
import PresetBar from './PresetBar.svelte';

interface Props {
	config: CustomizationConfig;
	currentState: CustomizationState;
	activePresetId?: string;
	onmaterialchange: (groupId: string, optionId: string) => void;
	onparttoggle: (partId: string, visible: boolean) => void;
	onmorphchange: (key: string, value: number) => void;
	onaccessorytoggle: (accessoryId: string, active: boolean) => void;
	onpresetselect: (preset: CustomizationPreset) => void;
	onreset: () => void;
}

let {
	config,
	currentState,
	activePresetId,
	onmaterialchange,
	onparttoggle,
	onmorphchange,
	onaccessorytoggle,
	onpresetselect,
	onreset,
}: Props = $props();

let collapsed = $state(false);

const disabledIds = $derived(checkConflicts(currentState, config));

const hasContent = $derived(
	(config.materialGroups?.length ?? 0) > 0 ||
		(config.toggleableParts?.length ?? 0) > 0 ||
		(config.morphTargetGroups?.length ?? 0) > 0 ||
		(config.attachmentPoints?.length ?? 0) > 0,
);
</script>

<div class="controls" class:collapsed>
	<IconButton
		variant="outline"
		class="controls-toggle"
		icon={collapsed ? 'i-lucide-panel-left-open' : 'i-lucide-panel-right-open'}
		label={collapsed ? 'Expand controls' : 'Collapse controls'}
		onclick={() => (collapsed = !collapsed)}
	/>

	{#if !collapsed && hasContent}
		<div class="controls-scroll">
			<div class="controls-header">
				<h2 class="controls-title">Customize</h2>
				<Button variant="ghost" size="sm" class="reset-btn" onclick={onreset}>
					<span class="i-lucide-rotate-ccw" aria-hidden="true"></span>
					Reset
				</Button>
			</div>

			{#if config.presets?.length}
				<section class="controls-section">
					<PresetBar presets={config.presets} activeId={activePresetId} onselect={onpresetselect} />
				</section>
			{/if}

			{#if config.materialGroups?.length}
				<section class="controls-section">
					{#each config.materialGroups as group (group.id)}
						<MaterialPicker
							{group}
							selectedId={currentState.materials[group.id] ?? group.defaultOptionId}
							{disabledIds}
							onselect={(optionId) => onmaterialchange(group.id, optionId)}
						/>
					{/each}
				</section>
			{/if}

			{#if config.toggleableParts?.length}
				<section class="controls-section">
					<PartToggleList
						parts={config.toggleableParts}
						visibility={currentState.partVisibility}
						ontoggle={onparttoggle}
					/>
				</section>
			{/if}

			{#if config.morphTargetGroups?.length}
				<section class="controls-section">
					<MorphTargetSliders
						groups={config.morphTargetGroups}
						values={currentState.morphValues}
						onchange={onmorphchange}
					/>
				</section>
			{/if}

			{#if config.attachmentPoints?.length}
				<section class="controls-section">
					<AccessoryPicker
						points={config.attachmentPoints}
						enabled={currentState.accessories}
						{disabledIds}
						ontoggle={onaccessorytoggle}
					/>
				</section>
			{/if}
		</div>
	{/if}
</div>

<style>
	.controls {
		position: relative;
		width: 280px;
		background: color-mix(in srgb, var(--color-bg) 95%, transparent);
		backdrop-filter: blur(12px);
		-webkit-backdrop-filter: blur(12px);
		border-left: 1px solid var(--color-border);
		display: flex;
		flex-direction: column;
		overflow: hidden;
		flex-shrink: 0;
	}

	.controls.collapsed {
		width: auto;
	}

	/* The frosted tab hanging off the controls' leading edge. */
	.controls :global(.controls-toggle) {
		position: absolute;
		top: var(--spacing-3);
		left: calc(-1 * var(--spacing-1));
		transform: translateX(-100%);
		background: color-mix(in srgb, var(--color-bg) 90%, transparent);
		backdrop-filter: blur(12px);
		border-radius: var(--radius-sm);
		z-index: 2;
	}

	.controls :global(.controls-toggle:hover:not(:disabled)) {
		background: color-mix(in srgb, var(--color-fg) 8%, transparent);
	}

	.controls-scroll {
		flex: 1;
		overflow-y: auto;
		padding: var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
		scrollbar-width: thin;
	}

	.controls-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.controls-title {
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-fg);
		margin: 0;
	}

	.controls-header :global(.reset-btn) {
		gap: var(--spacing-1);
		height: auto;
		padding: var(--spacing-1) var(--spacing-2);
		border-radius: var(--radius-sm);
		color: var(--color-muted);
		font-size: var(--text-fluid-xs);
		font-weight: inherit;
	}

	.controls-section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		padding-bottom: var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
	}

	.controls-section:last-child {
		border-bottom: none;
		padding-bottom: 0;
	}

	@media (max-width: 768px) {
		.controls {
			position: fixed;
			bottom: 0;
			left: 0;
			right: 0;
			width: 100%;
			max-height: 50dvh;
			border-left: none;
			border-top: 1px solid var(--color-border);
			border-radius: var(--radius-lg) var(--radius-lg) 0 0;
			z-index: 10;
		}

		.controls.collapsed {
			max-height: 0;
			border-top: none;
		}

		.controls :global(.controls-toggle) {
			top: auto;
			bottom: calc(100% + var(--spacing-2));
			left: 50%;
			transform: translateX(-50%);
		}

		.controls.collapsed :global(.controls-toggle) {
			bottom: var(--spacing-3);
		}
	}
</style>

<script lang="ts">
import type { Group } from 'three';
import { NeutralToneMapping } from 'three';
import DemandCanvas from '#lib/components/composites/demand-canvas/DemandCanvas.svelte';
import { BoundaryFallback } from '#lib/components/composites/index.ts';
import AssetScene from './AssetScene.svelte';

interface Props {
	asset?: Group;
	label: string;
	unavailableTitle: string;
	unavailableDescription: string;
	onpainted?: () => void;
	wireframe?: boolean;
	grid?: boolean;
	frameKey?: number;
}

let {
	asset,
	label,
	unavailableTitle,
	unavailableDescription,
	onpainted,
	wireframe = false,
	grid = false,
	frameKey = 0,
}: Props = $props();
</script>

<svelte:boundary>
	<div class="asset-canvas" data-testid="asset-canvas" role="img" aria-label={label}>
		<DemandCanvas renderMode="on-demand" toneMapping={NeutralToneMapping}>
			<AssetScene {asset} {onpainted} {wireframe} {grid} {frameKey} />
		</DemandCanvas>
	</div>

	{#snippet failed(_error: unknown, reset: () => void)}
		<BoundaryFallback title={unavailableTitle} description={unavailableDescription} minHeight="100%" {reset} />
	{/snippet}
</svelte:boundary>

<style>
	.asset-canvas {
		width: 100%;
		height: 100%;
		touch-action: none;
	}
</style>

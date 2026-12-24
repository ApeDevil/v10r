<script lang="ts">
import ToggleGroup from '#lib/components/primitives/toggle-group/ToggleGroup.svelte';
import {
	activeEdges,
	FLOW_EDGES,
	FLOW_NODES,
	FLOW_SCENARIO_ORDER,
	FLOW_SCENARIOS,
	type FlowEdge,
	type FlowNodeId,
	type FlowScenarioId,
} from '#lib/showcases/read-aloud/data-flow.ts';
import type { ReadAloudCopy } from '#lib/showcases/read-aloud/showcase-copy.ts';

interface Props {
	copy: ReadAloudCopy;
	now: FlowScenarioId | null;
}

let { copy, now }: Props = $props();

const NODE = { width: 172, height: 52 } as const;
const OFFSET: Partial<Record<FlowEdge['id'], number>> = {
	request: -9,
	'model-bytes': 9,
	'verify-store': -9,
	delete: 9,
};

let chosen = $state('');
const shown = $derived((chosen || now || 'native') as FlowScenarioId);
const active = $derived(activeEdges(shown));
const steps = $derived(FLOW_SCENARIOS[shown]);
const nodeAt = (id: FlowNodeId) => FLOW_NODES.find((node) => node.id === id) ?? FLOW_NODES[0];

function geometry(edge: FlowEdge) {
	const from = nodeAt(edge.from);
	const to = nodeAt(edge.to);
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const length = Math.hypot(dx, dy);
	const ux = dx / length;
	const uy = dy / length;
	const clip = (sign: number) =>
		Math.min(NODE.width / 2 / Math.max(Math.abs(ux), 1e-6), NODE.height / 2 / Math.max(Math.abs(uy), 1e-6)) * sign;
	const offset = OFFSET[edge.id] ?? 0;
	const ox = -uy * offset;
	const oy = ux * offset;
	const start = clip(1) + 4;
	const end = length - clip(1) - 6;
	return {
		x1: from.x + ux * start + ox,
		y1: from.y + uy * start + oy,
		x2: from.x + ux * end + ox,
		y2: from.y + uy * end + oy,
		mx: from.x + ux * (length / 2) + ox * 2.4,
		my: from.y + uy * (length / 2) + oy * 2.4,
	};
}

const items = $derived(
	FLOW_SCENARIO_ORDER.map((id) => ({
		value: id,
		label: copy[`scenario_${id}`],
	})),
);
</script>

<div class="flow">
	<div class="selector">
		<span class="selector-label" id="flow-selector">{copy.flow_selector}</span>
		<ToggleGroup bind:value={chosen} items={items} size="sm" />
	</div>

	<p class="mode" data-flow-mode={shown === now ? 'now' : 'explained'}>
		{shown === now ? copy.flow_now : copy.flow_explained}: {copy[`scenario_${shown}`]}
	</p>

	<svg viewBox="0 0 840 400" role="img" aria-labelledby="flow-title" class="drawing">
		<title id="flow-title">{copy.flow_heading}: {copy[`scenario_${shown}`]}</title>
		<defs>
			<marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
				<path d="M0 0 L10 5 L0 10 z" class="arrow-head"></path>
			</marker>
			<marker id="flow-arrow-idle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
				<path d="M0 0 L10 5 L0 10 z" class="arrow-head idle"></path>
			</marker>
		</defs>
		<rect x="235" y="14" width="590" height="372" rx="18" class="boundary"></rect>
		<text x="250" y="38" class="boundary-label">{copy.boundary}</text>
		{#each FLOW_EDGES as edge (edge.id)}
			{@const line = geometry(edge)}
			{@const on = active.has(edge.id)}
			<line
				x1={line.x1}
				y1={line.y1}
				x2={line.x2}
				y2={line.y2}
				class="edge"
				class:on
				class:crossing={edge.crossesBoundary}
				data-flow-edge={edge.id}
				data-active={on ? 'true' : 'false'}
				marker-end={on ? 'url(#flow-arrow)' : 'url(#flow-arrow-idle)'}
			></line>
			{#if on}
				<circle cx={line.mx} cy={line.my} r="10" class="badge"></circle>
				<text x={line.mx} y={line.my + 4} class="badge-number">{steps.indexOf(edge.id) + 1}</text>
			{/if}
		{/each}
		{#each FLOW_NODES as node (node.id)}
			<g class="node" class:outside={!node.onDevice}>
				<rect x={node.x - NODE.width / 2} y={node.y - NODE.height / 2} width={NODE.width} height={NODE.height} rx="10"></rect>
				<text x={node.x} y={node.y + 5}>{copy[`node_${node.id.replaceAll('-', '_')}` as keyof ReadAloudCopy]}</text>
			</g>
		{/each}
	</svg>

	<ol class="steps" aria-label={copy[`scenario_${shown}`]}>
		{#each steps as step}
			<li data-flow-step={step}>{copy[`step_${step.replaceAll('-', '_')}` as keyof ReadAloudCopy]}</li>
		{/each}
	</ol>

	<ul class="never">
		<li>{copy.never_upload}</li>
		<li>{copy.never_proxy}</li>
		<li>{copy.never_server}</li>
	</ul>
</div>

<style>
	.flow {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--spacing-4);
	}

	.selector {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-3);
	}

	.selector-label,
	.mode {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.mode[data-flow-mode='now'] {
		color: var(--color-fg);
		font-weight: 600;
	}

	.drawing {
		inline-size: 100%;
		block-size: auto;
		font-size: 15px;
	}

	.boundary {
		fill: none;
		stroke: var(--color-border);
		stroke-width: 2;
		stroke-dasharray: 8 6;
	}

	.boundary-label {
		fill: var(--color-muted);
		font-weight: 600;
	}

	.edge {
		stroke: var(--color-border);
		stroke-width: 1.5;
		stroke-dasharray: 4 5;
	}

	.edge.on {
		stroke: var(--color-primary);
		stroke-width: 3;
		stroke-dasharray: none;
	}

	.arrow-head {
		fill: var(--color-primary);
	}

	.arrow-head.idle {
		fill: var(--color-border);
	}

	.badge {
		fill: var(--color-primary);
	}

	.badge-number {
		fill: var(--color-on-primary);
		font-size: 12px;
		font-weight: 700;
		text-anchor: middle;
	}

	.node rect {
		fill: var(--color-bg);
		stroke: var(--color-fg);
		stroke-width: 1.5;
	}

	.node.outside rect {
		stroke-dasharray: 3 3;
	}

	.node text {
		fill: var(--color-fg);
		text-anchor: middle;
	}

	.steps {
		display: grid;
		gap: var(--spacing-2);
		padding-inline-start: var(--spacing-6);
	}

	.never {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-6);
		padding: 0;
		list-style: none;
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.never li::before {
		content: '× ';
		color: var(--color-error);
		font-weight: 700;
	}
</style>

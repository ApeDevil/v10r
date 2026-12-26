<script lang="ts">
/**
 * The Atlas stage: the whole ontology drawn in one stage perspective. Records and relationships are
 * the same elements in every perspective, keyed by identity, so a change of perspective moves each
 * record from its old place to its new one. That travel is the point: four drawings, one ontology.
 *
 * It draws what it is given and decides nothing: the records and relationships are the Atlas
 * projection's, the geometry is a layout's, the selection and its foundation chain are the page's.
 * Every record is a link (the URL is the state), so the stage works before hydration and from the
 * keyboard; hover and focus only light a neighbourhood.
 */

import { untrack } from 'svelte';
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import { type AtlasLayout, recordRadius, STAGE } from '#lib/ontology/atlas-layout.ts';
import type { FocusTier } from '#lib/ontology/atlas-pace.ts';
import AtlasMarks from './AtlasMarks.svelte';

interface StageRecord {
	id: string;
	title: string;
	kind: string;
	tier: string;
	maturity: string;
	group: string;
	incoming: number;
	freeStanding: boolean;
}

interface StageRelationship {
	type: string;
	from: string;
	to: string;
	level?: string;
	inheritedFrom?: string;
}

interface Props {
	records: StageRecord[];
	relationships: StageRelationship[];
	/** Group ids in taxonomy order: records leave for their new places group by group. */
	groups: string[];
	layout: AtlasLayout;
	/** The selected record, its relationships lit until another is chosen. */
	selected?: string | null;
	/** Records the selection rests on, transitively: lit with it. */
	chain?: string[];
	/** Ids the search and filters leave; null when nothing narrows. */
	matches?: string[] | null;
	/** The relationship types drawn. */
	relationshipTypes: string[];
	/**
	 * Each record's focus tier (`#lib/ontology/atlas-pace.ts`); absent is faint. Null draws every
	 * record alike.
	 */
	tiers?: Map<string, FocusTier> | null;
	/** The tiers come from the reader's pace, not from a selection: without scripts everything is drawn. */
	guided?: boolean;
	/** Where a first look starts: marked while the pace leads. */
	landmarks?: string[];
	/** The stage moves to the selected record, and rests when none is selected. */
	touring?: boolean;
	recordHref: (id: string) => string;
	/** Opens a record (a double click on its mark). */
	onopen?: (id: string) => void;
	label: string;
	words: { zoomAria: string; zoomIn: string; zoomOut: string; zoomReset: string };
	/** The registry's word for a kind or a maturity, in the page's language. */
	term: (word: string) => string;
}

let {
	records,
	relationships,
	groups,
	layout,
	selected = null,
	chain = [],
	matches = null,
	relationshipTypes,
	tiers = null,
	guided = false,
	landmarks = [],
	touring = false,
	recordHref,
	onopen,
	label,
	words,
	term,
}: Props = $props();

const MIN_ZOOM = 1;
const MAX_ZOOM = 7;
/** Zoom levels at which the middle and the near labels are worth their ink. */
const MID = 1.6;
const NEAR = 2.5;

let hovered = $state<string | null>(null);
let zoom = $state({ x: 0, y: 0, k: 1 });
let svg = $state<SVGSVGElement | null>(null);
/** Counts perspective changes after the first paint: guides, lines and labels settle only then. */
let travels = $state(0);
let seen = layout.perspective;
$effect(() => {
	if (layout.perspective !== seen) {
		seen = layout.perspective;
		travels += 1;
	}
});

const shown = $derived(new Set(relationshipTypes));
const lit = $derived(hovered ?? selected);
const neighbourhood = $derived.by(() => {
	if (!lit) return null;
	const ids = new Set([lit]);
	for (const relationship of relationships) {
		if (!shown.has(relationship.type)) continue;
		if (relationship.from === lit) ids.add(relationship.to);
		if (relationship.to === lit) ids.add(relationship.from);
	}
	if (lit === selected) for (const id of chain) ids.add(id);
	return ids;
});
/** The drawn figure the lit record belongs to (Constellation): its other members stay in view. */
const figure = $derived(lit ? layout.records[lit]?.figure : undefined);
const matched = $derived(matches ? new Set(matches) : null);
/** A relationship takes the fainter tier of its two ends. */
function tierOf(relationship: StageRelationship): FocusTier | undefined {
	const from = tiers?.get(relationship.from);
	const to = tiers?.get(relationship.to);
	if (!from || !to) return undefined;
	return from === 'sharp' && to === 'sharp' ? 'sharp' : 'previewed';
}
const groupIndex = $derived(new Map(groups.map((id, index) => [id, index])));

/** A relationship is lit when it touches the lit record, or links two records of the selection's chain. */
function hot(relationship: StageRelationship): boolean {
	if (!lit) return false;
	if (relationship.from === lit || relationship.to === lit) return true;
	return (
		lit === selected &&
		relationship.type !== 'references' &&
		(relationship.from === selected || chain.includes(relationship.from)) &&
		chain.includes(relationship.to)
	);
}

function hexagon(radius: number): string {
	const r = radius * 1.25;
	return [0, 1, 2, 3, 4, 5]
		.map((corner) => {
			const turn = (Math.PI / 3) * corner + Math.PI / 6;
			return `${(r * Math.cos(turn)).toFixed(1)},${(r * Math.sin(turn)).toFixed(1)}`;
		})
		.join(' ');
}

/** Stage coordinates of a pointer position, and the stage units one screen pixel covers. */
function stagePoint(event: { clientX: number; clientY: number }): { x: number; y: number; unit: number } {
	const box = svg?.getBoundingClientRect();
	if (!box) return { x: 0, y: 0, unit: 1 };
	const fitted = Math.min(box.width / STAGE.width, box.height / STAGE.height);
	return {
		x: (event.clientX - box.left - (box.width - STAGE.width * fitted) / 2) / fitted,
		y: (event.clientY - box.top - (box.height - STAGE.height * fitted) / 2) / fitted,
		unit: 1 / fitted,
	};
}

/**
 * Where the stage rests. On a wide screen that is the whole drawing; on a screen taller than the
 * drawing (a phone) it is the drawing at full height, the selected record in view, panned sideways.
 */
let home = $state({ x: 0, y: 0, k: 1 });
$effect(() => {
	const box = untrack(() => svg)?.getBoundingClientRect();
	if (!box || box.width === 0) return;
	const k = Math.min(MAX_ZOOM, (box.height / box.width) * (STAGE.width / STAGE.height));
	if (k < 1.15) return;
	const at = untrack(() => (selected ? layout.records[selected]?.x : undefined)) ?? STAGE.width / 2;
	const x = Math.max(STAGE.width * (1 - k), Math.min(0, STAGE.width / 2 - at * k));
	const rest = { x, y: (STAGE.height / 2) * (1 - k), k };
	home = rest;
	zoom = rest;
});

let gliding = $state(false);
$effect(() => {
	if (!touring) return;
	const at = selected ? layout.records[selected] : undefined;
	const k = untrack(() => home.k) * 1.9;
	gliding = true;
	zoom = at ? { x: STAGE.width / 2 - at.x * k, y: STAGE.height / 2 - at.y * k, k } : untrack(() => home);
	return () => {
		zoom = home;
	};
});

function zoomAt(x: number, y: number, k: number) {
	const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, k));
	if (next === MIN_ZOOM) {
		zoom = { x: 0, y: 0, k: 1 };
		return;
	}
	zoom = { x: x - (x - zoom.x) * (next / zoom.k), y: y - (y - zoom.y) * (next / zoom.k), k: next };
}

function onwheel(event: WheelEvent) {
	// A plain wheel scrolls the page; zooming takes Ctrl or ⌘ (a trackpad pinch arrives that way).
	if (!event.ctrlKey && !event.metaKey) return;
	event.preventDefault();
	gliding = false;
	const point = stagePoint(event);
	zoomAt(point.x, point.y, zoom.k * Math.exp(-event.deltaY * 0.01));
}

const pointers = new Map<number, { x: number; y: number }>();
let dragged = false;
let pinch = 0;

function onpointerdown(event: PointerEvent) {
	gliding = false;
	pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	dragged = false;
	if (pointers.size === 2) {
		const [a, b] = [...pointers.values()];
		pinch = Math.hypot(a.x - b.x, a.y - b.y);
	}
}

function onpointermove(event: PointerEvent) {
	const previous = pointers.get(event.pointerId);
	if (!previous) return;
	pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	if (pointers.size === 2) {
		const [a, b] = [...pointers.values()];
		const spread = Math.hypot(a.x - b.x, a.y - b.y);
		const middle = stagePoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
		if (pinch > 0) zoomAt(middle.x, middle.y, zoom.k * (spread / pinch));
		pinch = spread;
		dragged = true;
		return;
	}
	const dx = event.clientX - previous.x;
	const dy = event.clientY - previous.y;
	if (Math.abs(dx) + Math.abs(dy) > 2) dragged = true;
	if (zoom.k === 1) return;
	const { unit } = stagePoint(event);
	zoom = { ...zoom, x: zoom.x + dx * unit, y: zoom.y + dy * unit };
}

function onpointerup(event: PointerEvent) {
	pointers.delete(event.pointerId);
	if (pointers.size < 2) pinch = 0;
}

/** A drag that ends on a record is a pan, not a choice of that record. */
function onclickcapture(event: MouseEvent) {
	if (!dragged) return;
	event.preventDefault();
	event.stopPropagation();
	dragged = false;
}

/** From the keyboard: + and - zoom, 0 rests, the arrows pan a zoomed stage. Tab still walks the records. */
function onkeydown(event: KeyboardEvent) {
	if (event.ctrlKey || event.metaKey || event.altKey) return;
	const pan = 90 / zoom.k + 40;
	if (event.key === '+' || event.key === '=') step(1.5);
	else if (event.key === '-') step(1 / 1.5);
	else if (event.key === '0') zoom = home;
	else if (zoom.k > 1 && event.key === 'ArrowLeft') zoom = { ...zoom, x: zoom.x + pan };
	else if (zoom.k > 1 && event.key === 'ArrowRight') zoom = { ...zoom, x: zoom.x - pan };
	else if (zoom.k > 1 && event.key === 'ArrowUp') zoom = { ...zoom, y: zoom.y + pan };
	else if (zoom.k > 1 && event.key === 'ArrowDown') zoom = { ...zoom, y: zoom.y - pan };
	else return;
	event.preventDefault();
}

const step = (factor: number) => zoomAt(STAGE.width / 2, STAGE.height / 2, zoom.k * factor);
</script>

<div class="stage-frame">
	<svg
		bind:this={svg}
		class="stage"
		class:lit={neighbourhood !== null}
		class:tiered={tiers !== null}
		class:guided
		class:narrowed={matched !== null}
		class:few={matched !== null && matched.size <= 40}
		class:mid={zoom.k >= MID}
		class:near={zoom.k >= NEAR}
		class:panning={zoom.k > 1}
		class:free={zoom.k > home.k + 0.01}
		class:travelled={travels > 0}
		class:gliding
		class:touring
		data-perspective={layout.perspective}
		viewBox="0 0 {STAGE.width} {STAGE.height}"
		preserveAspectRatio="xMidYMid meet"
		role="group"
		aria-label={label}
		style:--label-scale={(1 / zoom.k ** 0.55).toFixed(3)}
		{onwheel}
		{onpointerdown}
		{onpointermove}
		{onpointerup}
		onpointercancel={onpointerup}
		onpointerleave={onpointerup}
		{onclickcapture}
		{onkeydown}
	>
		<AtlasMarks prefix="atlas" />
		<g transform="translate({zoom.x.toFixed(1)},{zoom.y.toFixed(1)}) scale({zoom.k.toFixed(3)})">
			{#key layout.perspective}
				<g class="guides settle" aria-hidden="true">
					{#each layout.guides as guide, index (index)}
						{#if guide.shape === 'rect'}
							<rect class={guide.role} x={guide.x} y={guide.y} width={guide.width} height={guide.height} />
						{:else if guide.shape === 'line'}
							<line class={guide.role} x1={guide.x1} y1={guide.y1} x2={guide.x2} y2={guide.y2} />
						{:else if guide.shape === 'path'}
							<path class={guide.role} d={guide.d} />
						{:else if guide.along}
							<path id="atlas-along-{index}" class="along" d={guide.along} />
							<text class={guide.role} dy={guide.y}>
								<textPath href="#atlas-along-{index}" startOffset="50%" text-anchor="middle">{guide.text}</textPath>
							</text>
						{:else}
							<text
								class={guide.role}
								x={guide.x}
								y={guide.y}
								text-anchor={guide.anchor ?? 'start'}
								transform={guide.rotate ? `rotate(${guide.rotate} ${guide.x} ${guide.y})` : undefined}>{guide.text}</text
							>
						{/if}
					{/each}
				</g>
				<g class="relationships settle" aria-hidden="true">
					{#each relationships as relationship, index (index)}
						{#if shown.has(relationship.type)}
							<path
								class="relationship {relationship.type} {relationship.level ?? ''}"
								class:inherited={relationship.inheritedFrom !== undefined}
								class:hot={hot(relationship)}
								class:sharp={tierOf(relationship) === 'sharp'}
								class:previewed={tierOf(relationship) === 'previewed'}
								class:kin={figure !== undefined && layout.records[relationship.from]?.figure === figure}
								d={layout.paths[index]}
							/>
						{/if}
					{/each}
				</g>
			{/key}
			<g class="records">
				{#each records as record (record.id)}
					{@const placed = layout.records[record.id]}
					{@const radius = recordRadius(record.incoming)}
					<a
						class="record {record.kind} {record.tier} {record.maturity}"
						class:free={record.freeStanding}
						class:hot={neighbourhood?.has(record.id) ?? false}
						class:sharp={tiers?.get(record.id) === 'sharp'}
						class:previewed={tiers?.get(record.id) === 'previewed'}
						class:landmark={guided && landmarks.includes(record.id)}
						class:kin={figure !== undefined && placed.figure === figure}
						class:selected={record.id === selected}
						class:match={matched?.has(record.id) ?? false}
						href={recordHref(record.id)}
						rel="nofollow"
						aria-label="{record.title}, {term(record.kind)}, {term(record.maturity)}"
						aria-current={record.id === selected ? 'true' : undefined}
						data-id={record.id}
						data-sveltekit-reset="false"
						style:transform="translate({placed.x}px, {placed.y}px)"
						style:--delay="{(groupIndex.get(record.group) ?? 0) * 45}ms"
						onpointerenter={() => (hovered = record.id)}
						onpointerleave={() => (hovered = null)}
						onfocus={() => (hovered = record.id)}
						onblur={() => (hovered = null)}
						ondblclick={() => onopen?.(record.id)}
					>
						<circle class="reach" r={Math.max(radius + 5, 9)} />
						<g class="mark" style:transform="scale({placed.scale})">
							{#if record.maturity === 'demonstrated' || record.maturity === 'proven'}
								<circle class="ring" r={radius + 2.6} />
							{/if}
							{#if record.maturity === 'proven'}<circle class="ring" r={radius + 4.6} />{/if}
							{#if record.kind === 'principle'}
								<polygon class="shape" points={hexagon(radius)} />
							{:else if record.kind === 'workflow'}
								<rect class="shape" x={-radius} y={-radius} width={radius * 2} height={radius * 2} rx="1.5" />
							{:else}
								<circle class="shape" r={radius} />
							{/if}
						</g>
						{#key layout.perspective}
							<text
								class="label settle {placed.label.reach}"
								x={placed.label.x}
								y={placed.label.y}
								text-anchor={placed.label.anchor}
								transform={placed.label.rotate ? `rotate(${placed.label.rotate})` : undefined}
								style:--size="{placed.label.size}px">{placed.label.text}</text
							>
						{/key}
					</a>
				{/each}
			</g>
		</g>
	</svg>
	<div class="zoom" role="group" aria-label={words.zoomAria}>
		<IconButton icon="i-lucide-plus" label={words.zoomIn} size="sm" variant="outline" onclick={() => step(1.5)} />
		<IconButton
			icon="i-lucide-minus"
			label={words.zoomOut}
			size="sm"
			variant="outline"
			disabled={zoom.k === 1}
			onclick={() => step(1 / 1.5)}
		/>
		<IconButton
			icon="i-lucide-maximize"
			label={words.zoomReset}
			size="sm"
			variant="outline"
			disabled={zoom.k === home.k && zoom.x === home.x && zoom.y === home.y}
			onclick={() => (zoom = home)}
		/>
	</div>
</div>

<style>
	.stage-frame {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.stage {
		display: block;
		width: 100%;
		height: 100%;
		user-select: none;
		touch-action: pan-y;
	}
	.stage.gliding > g {
		transition: transform 800ms cubic-bezier(0.5, 0, 0.15, 1);
	}
	.stage.panning {
		cursor: grab;
	}
	/* At rest a vertical swipe scrolls the page; zoomed in past rest, every gesture is the stage's. */
	.stage.free {
		touch-action: none;
	}
	/* The controls sit above the frame's right corner, in every perspective, never on the drawing. */
	.zoom {
		position: absolute;
		right: 0;
		bottom: calc(100% + var(--spacing-2));
		display: flex;
		gap: var(--spacing-1);
	}

	/* Relationships: line style first, colour second, so every palette keeps them apart. */
	.relationship {
		fill: none;
		stroke-width: 1.15;
		opacity: 0.5;
		transition:
			opacity var(--duration-normal) var(--ease-default),
			stroke-width var(--duration-normal) var(--ease-default);
	}
	.relationship.builds_on {
		stroke: var(--color-primary);
		marker-end: url(#atlas-arrow);
	}
	.relationship.composes {
		stroke: var(--color-accent);
		stroke-width: 1.5;
		marker-start: url(#atlas-diamond);
	}
	.relationship.composes.conditional {
		stroke-dasharray: 6 3;
		marker-start: url(#atlas-diamond-open);
	}
	.relationship.composes.optional {
		stroke-dasharray: 1.5 3.5;
		stroke-linecap: round;
		marker-start: url(#atlas-diamond-open);
	}
	.relationship.specializes {
		stroke: var(--color-fg);
		stroke-width: 1.3;
		marker-end: url(#atlas-triangle);
	}
	.relationship.references {
		stroke: var(--color-muted);
		stroke-width: 1;
		stroke-dasharray: 1 3;
		marker-end: url(#atlas-open);
	}
	/* Held by inheritance from a generalization: the same line, drawn lighter. */
	.relationship.inherited {
		stroke-width: 0.9;
		opacity: 0.38;
	}
	[data-perspective='plate'] .relationship {
		opacity: 0.2;
	}
	[data-perspective='wheel'] .relationship {
		opacity: 0.62;
	}

	.record {
		cursor: pointer;
		outline: none;
		transition:
			transform 950ms cubic-bezier(0.5, 0, 0.15, 1) var(--delay, 0ms),
			opacity var(--duration-normal) var(--ease-default);
	}
	.reach {
		fill: transparent;
	}
	.mark {
		transition: transform 950ms cubic-bezier(0.5, 0, 0.15, 1);
	}
	.shape {
		fill: var(--surface-1);
		stroke: var(--color-fg);
		stroke-width: 1.2;
		transition:
			fill var(--duration-fast) var(--ease-default),
			stroke var(--duration-fast) var(--ease-default);
	}
	.record.deep .shape {
		fill: var(--color-fg);
	}
	.record.planned .shape {
		stroke-dasharray: 2 1.6;
	}
	.ring {
		fill: none;
		stroke: var(--color-fg);
		stroke-width: 0.7;
		opacity: 0.55;
	}
	.record.free .shape,
	.record.free .ring {
		stroke: var(--color-muted);
	}
	.record.free.deep .shape {
		fill: var(--color-muted);
	}
	.record.selected .shape,
	.record:focus-visible .shape {
		stroke: var(--color-primary);
		stroke-width: 2.8;
	}
	.record:hover .shape {
		stroke: var(--color-primary);
	}
	/* Keyboard focus: a ring of its own outside the mark, so it never reads as selection. */
	.record:focus-visible .reach {
		stroke: var(--color-primary);
		stroke-width: 1.6;
	}
	.record.match .shape {
		stroke-width: 1.8;
	}

	/* Labels: shown by reach, held at a readable size as the reader zooms. */
	.label {
		font-family: var(--font-body, system-ui, sans-serif);
		font-size: calc(var(--size) * var(--label-scale, 1));
		fill: var(--color-body);
		pointer-events: none;
		opacity: 0;
		transition: opacity var(--duration-normal) var(--ease-default);
	}
	.label.far,
	.stage.mid .label.mid,
	.stage.near .label.near,
	.record:hover .label,
	.record:focus-visible .label {
		opacity: 0.94;
	}

	/* A lit neighbourhood: everything else steps back. */
	.stage.lit:not(.tiered) .relationship {
		opacity: 0.09;
	}
	.stage.lit:not(.tiered) .relationship.kin {
		opacity: 0.3;
	}
	.stage.lit:not(.tiered) .relationship.hot {
		opacity: 1;
		stroke-width: 2;
	}
	.stage.lit:not(.tiered) .record {
		opacity: 0.34;
	}
	.stage.lit:not(.tiered) .record.kin {
		opacity: 0.72;
	}
	/* The Wheel and the Plate name every record, so the context around a lit neighbourhood stays readable. */
	[data-perspective='wheel'].lit:not(.tiered) .record:not(.hot),
	[data-perspective='plate'].lit:not(.tiered) .record:not(.hot) {
		opacity: 0.6;
	}
	[data-perspective='wheel'].lit:not(.tiered) .relationship:not(.hot) {
		opacity: 0.16;
	}
	.stage.lit:not(.tiered) .record:not(.hot) .label {
		opacity: 0;
	}
	.stage.lit:not(.tiered) .record.kin:not(.hot) .label.far,
	[data-perspective='wheel'].lit:not(.tiered) .record:not(.hot) .label,
	[data-perspective='plate'].lit:not(.tiered) .record:not(.hot) .label {
		opacity: 0.85;
	}
	.stage.lit:not(.tiered) .record.hot {
		opacity: 1;
	}
	.stage.lit:not(.tiered) .record.hot .label {
		opacity: 1;
		font-weight: 600;
	}

	/*
	 * Focus tiers (the reader's pace, or a selection): the focus sharp, the next ring previewed,
	 * the rest faint but still there, so the overview is never lost. Hover lights a neighbourhood above it.
	 */
	.stage.tiered .record {
		opacity: 0.1;
	}
	.stage.tiered .record.previewed {
		opacity: 0.5;
	}
	.stage.tiered .record.sharp,
	.stage.tiered .record.hot,
	.stage.tiered .record:focus-visible {
		opacity: 1;
	}
	.stage.tiered .record:not(.sharp, .hot) .label {
		opacity: 0;
	}
	/* Sharp records keep their label's reach (dense bands name on zoom); a lit or chosen one is always named. */
	.stage.tiered .record.sharp .label.far,
	.stage.tiered.mid .record.sharp .label.mid,
	.stage.tiered.near .record.sharp .label.near,
	.stage.tiered .record.landmark .label,
	.stage.tiered .record.selected .label,
	.stage.tiered .record.hot .label,
	.stage.tiered .record:hover .label,
	.stage.tiered .record:focus-visible .label {
		opacity: 1;
	}
	.stage.tiered .record.selected .label,
	.stage.guided .record.landmark .label {
		font-weight: 600;
	}
	/* While the pace leads, the landmarks carry a halo and a larger name: the place to start. */
	.stage.guided .record.landmark .reach {
		fill: color-mix(in srgb, var(--color-primary) 14%, transparent);
		stroke: var(--color-primary);
		stroke-width: 1.2;
	}
	.stage.touring .record.selected .label {
		paint-order: stroke;
		stroke: var(--surface-1);
		stroke-width: 4px;
	}
	.stage.touring .record.selected .label,
	.stage.guided .record.landmark .label {
		font-size: calc(var(--size) * var(--label-scale, 1) * 1.45);
	}
	.stage.tiered .relationship {
		opacity: 0.05;
	}
	.stage.tiered .relationship.previewed {
		opacity: 0.16;
	}
	.stage.tiered .relationship.sharp {
		opacity: 0.85;
	}
	.stage.tiered .relationship.hot {
		opacity: 1;
		stroke-width: 2;
	}
	/* The Wheel and the Plate name every record: the faint ones stay readable as context. */
	[data-perspective='wheel'].tiered .record,
	[data-perspective='plate'].tiered .record {
		opacity: 0.4;
	}
	[data-perspective='wheel'].tiered .record.previewed,
	[data-perspective='plate'].tiered .record.previewed {
		opacity: 0.65;
	}
	.stage[data-perspective='wheel'].tiered .record .label,
	.stage[data-perspective='plate'].tiered .record .label {
		opacity: 0.8;
	}

	/* A search or filter: what it leaves stays, the rest steps back. */
	.stage.narrowed:not(.lit) .record:not(.match) {
		opacity: 0.16;
	}
	.stage.narrowed:not(.lit) .relationship {
		opacity: 0.1;
	}
	.stage.narrowed.few:not(.lit) .record.match .label {
		opacity: 1;
	}

	.guides {
		pointer-events: none;
	}
	.along {
		fill: none;
		stroke: none;
	}
	.band-hatch {
		fill: url(#atlas-hatch);
		opacity: 0.55;
	}
	.band-stipple {
		fill: url(#atlas-stipple);
		opacity: 0.5;
	}
	.band-floor {
		stroke: var(--color-fg);
		stroke-width: 0.7;
		opacity: 0.55;
	}
	.column-rule {
		stroke: var(--color-muted);
		stroke-width: 0.4;
		stroke-dasharray: 1 4;
		opacity: 0.28;
	}
	.band-name,
	.group {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-weight: 500;
		fill: var(--color-heading);
	}
	.band-name {
		font-size: 12px;
		letter-spacing: 0.16em;
	}
	.group {
		font-size: 12px;
		letter-spacing: 0.14em;
	}
	.band-tick {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 13px;
		letter-spacing: 0.1em;
		fill: var(--color-muted);
	}
	.band-note {
		font-family: var(--font-body, system-ui, sans-serif);
		font-size: 9.6px;
		fill: var(--color-muted);
	}
	.category {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 9.2px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		fill: var(--color-body);
	}
	.bracket,
	.frame,
	.group-arc {
		fill: none;
		stroke: var(--color-fg);
		stroke-width: 1;
	}
	.category-frame {
		fill: none;
		stroke: var(--color-muted);
		stroke-width: 0.6;
		stroke-dasharray: 2 3;
		opacity: 0.8;
	}
	.category-arc {
		fill: none;
		stroke: var(--color-muted);
		stroke-width: 2.4;
		opacity: 0.6;
	}
	.horizon {
		fill: none;
		stroke: var(--color-muted);
		stroke-width: 0.8;
		stroke-dasharray: 1 5;
		stroke-linecap: round;
		opacity: 0.7;
	}

	/* After a change of perspective the records travel first; guides, lines and labels settle behind them. */
	.stage.travelled .settle {
		animation: settle 420ms var(--ease-out) 620ms both;
	}
	@keyframes settle {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.stage.gliding > g,
		.record,
		.mark,
		.relationship,
		.label {
			transition: none;
		}
		.stage.travelled .settle {
			animation: none;
		}
	}
</style>

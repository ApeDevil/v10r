<!--
@component
ExplainerPanel — a technology explainer on show: its picture, the modes it can be seen in, its
operating sequence and its text.

It is everything inside the explainer dialog and nothing of the dialog itself, so the same
component is the page's own content before a script has run and the laboratory's specimen. The
text and the still SVG picture are complete without a script and without WebGL; the 3D render
backend is fetched only after that is on screen, and only where a probe says it can run.
-->
<script lang="ts">
import { untrack } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import type GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import type { GlyphCanvasStatus } from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import { GlyphSvg, webglAvailable } from '#lib/components/3d/glyphs/index.ts';
import { Badge, Button, IconButton } from '#lib/components/primitives/index.ts';
import { EXPLAINER_SHOWN } from '#lib/explainers/explainer-address.ts';
import { atStep, PLAYBACK_SPEEDS, type PlaybackSpeed, restarted, stepped } from '#lib/explainers/explainer-playback.ts';
import { explainerPose } from '#lib/explainers/explainer-pose.ts';
import {
	EXPLAINER_MODES,
	type ExplainerMode,
	type ExplanationBasis,
	type TechnologyExplainer,
} from '#lib/explainers/technology-explainer.ts';
import { type GlyphDefinition, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { poseOf, solidBounds } from '#lib/glyphs/glyph-pose.ts';
import { GLYPH_FRAME, projectPoint } from '#lib/glyphs/isometric-projection.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { createUrlState } from '#lib/state/url-state.svelte.ts';
import { PlaybackClock } from './playback-clock.state.svelte.ts';

interface Props {
	explainer: TechnologyExplainer;
	/** The definitions the picture needs, as the server sent them. */
	glyphs: readonly GlyphDefinition[];
	/** How sure the subject itself is, in the reader's language, when it is not settled. */
	qualified?: { label: string; severe: boolean };
	/** The reader's rendering preference: `svg` never fetches the 3D render backend. */
	rendering?: 'auto' | '3d' | 'svg';
}

let { explainer, glyphs, qualified, rendering = 'auto' }: Props = $props();

// ── What is on show: in the address, so a link reproduces it ─────────────────────────────────

const shown = createUrlState(EXPLAINER_SHOWN, { write: 'shallow' });
const enclosed = $derived((explainer.picture.enclosure ?? []).length > 0);
const mode = $derived<ExplainerMode>(enclosed ? shown.values.mode : 'assembled');
const element = $derived(explainer.elements.find((candidate) => candidate.id === shown.values.element));

const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)', false);
// svelte-ignore state_referenced_locally
const statedStep = explainer.steps.findIndex((step) => step.id === shown.values.step);
// svelte-ignore state_referenced_locally
const clock = new PlaybackClock(explainer.steps.length, statedStep < 0 ? undefined : statedStep);
const playback = $derived(clock.playback);
const step = $derived(playback.step === undefined ? undefined : explainer.steps[playback.step]);

function showStep(index: number | undefined) {
	clock.set(atStep(playback, index));
	shown.set({ step: index === undefined ? null : explainer.steps[index].id, element: null });
}
function stepBy(by: 1 | -1) {
	const next = stepped(playback, by, explainer.steps.length);
	clock.set(next);
	shown.set({ step: next.step === undefined ? null : explainer.steps[next.step].id, element: null });
}
function restart() {
	clock.set(restarted(playback, explainer.steps.length));
	shown.set({ step: null, element: null, paused: false });
}
function pick(id: string) {
	if (element?.id === id) {
		shown.set({ element: null });
		return;
	}
	// An element at work in one step brings that step with it: text, picture and motion agree.
	// The step on show keeps it if it is at work there; else the first step it is at work in.
	const at =
		step?.elements.includes(id) && playback.step !== undefined
			? playback.step
			: explainer.steps.findIndex((candidate) => candidate.elements.includes(id));
	if (at >= 0 && at !== playback.step) clock.set(atStep(playback, at));
	// A closed housing hides what was picked, unless the housing is what was picked.
	const inside = !(explainer.picture.enclosure ?? []).some((feature) =>
		explainer.elements.find((candidate) => candidate.id === id)?.features.includes(feature),
	);
	shown.set({
		element: id,
		...(at >= 0 ? { step: explainer.steps[at].id } : {}),
		...(mode === 'assembled' && enclosed && inside ? { mode: 'revealed' as const } : {}),
	});
}

// ── The picture: one pose per moment, on either render backend ───────────────────────────────

const library = $derived(glyphLibrary(glyphs));
const rest = $derived(poseOf(library, explainer.picture.glyph));
const intent = $derived(library.get(explainer.picture.glyph)?.intent ?? explainer.title);

/** How far the elements have moved apart; it follows the mode, at once where motion is reduced. */
// svelte-ignore state_referenced_locally
let spread = $state(mode === 'exploded' ? 1 : 0);
$effect(() => {
	const goal = mode === 'exploded' ? 1 : 0;
	if (untrack(() => spread) === goal) return;
	if (reducedMotion.current) {
		spread = goal;
		return;
	}
	let last = performance.now();
	let frame = requestAnimationFrame(function move(now: number) {
		const next = spread + ((goal > spread ? 1 : -1) * (now - last)) / 420;
		last = now;
		spread = goal > spread ? Math.min(goal, next) : Math.max(goal, next);
		if (spread !== goal) frame = requestAnimationFrame(move);
	});
	return () => cancelAnimationFrame(frame);
});

const pose = $derived(
	explainerPose(explainer, rest, {
		mode,
		...(step ? { step: step.id } : {}),
		...(element ? { element: element.id } : {}),
		elapsed: playback.elapsed,
		spread: spread * spread * (3 - 2 * spread),
	}),
);

const ZOOMS = [1, 1.5, 2.25, 3] as const;
let zoom = $state(1);
let turn = $state(0);
const zoomBy = (by: 1 | -1) => {
	const at = ZOOMS.findIndex((value) => value >= zoom - 1e-6);
	zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, at + by))];
};

/** The middle of the element in focus, in picture units, as the view at hand sees it. */
const focusCentre = $derived.by<[number, number]>(() => {
	if (!element) return [0, 0];
	const solids = rest.solids.filter((solid) => element.features.includes(solid.feature));
	if (solids.length === 0) return [0, 0];
	const bounds = solids.map(solidBounds);
	const middle = [0, 1, 2].map(
		(axis) =>
			(Math.min(...bounds.map((bound) => bound.min[axis])) + Math.max(...bounds.map((bound) => bound.max[axis]))) / 2,
	);
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	const [x, y] = projectPoint([middle[0] * cos - middle[2] * sin, middle[1], middle[0] * sin + middle[2] * cos]);
	return [x * SVG_UNITS, y * SVG_UNITS];
});
/** Zooming closes in on the element in focus; without one, on the middle of the picture. */
const viewBox = $derived.by(() => {
	const size = (GLYPH_FRAME * SVG_UNITS * (1 + 0.3 * spread)) / zoom;
	const pull = 1 - 1 / zoom;
	const [x, y] = [focusCentre[0] * pull, focusCentre[1] * pull];
	return [x - size / 2, y - size / 2, size, size].map((value) => Math.round(value * 10) / 10).join(' ');
});

// ── 3D: added once the still picture is on screen, where it can run ──────────────────────────

let Canvas = $state<typeof GlyphCanvas>();
let canvasStatus = $state<GlyphCanvasStatus>();
let probe = $state<boolean>();
$effect(() => {
	if (rendering === 'svg') {
		probe = undefined;
		return;
	}
	probe = webglAvailable({ acceptSoftware: rendering === '3d' });
	if (probe && !untrack(() => Canvas)) {
		import('#lib/components/3d/glyphs/GlyphCanvas.svelte').then(
			(module) => {
				Canvas = module.default;
			},
			() => {
				probe = false;
			},
		);
	}
});
const wants3d = $derived(rendering !== 'svg' && probe === true);
const drawing3d = $derived(wants3d && canvasStatus === 'drawing');
const coarsePointer = new MediaQuery('(pointer: coarse)', false);

// ── Pointer: drag turns the 3D view, two fingers zoom; a vertical swipe still scrolls ────────

const pointers = new Map<number, { x: number; y: number }>();
let pinch: { distance: number; zoom: number } | undefined;
let dragFrom: { x: number; turn: number } | undefined;
const spanOf = () => {
	const [a, b] = [...pointers.values()];
	return Math.hypot(a.x - b.x, a.y - b.y);
};
function pointerdown(event: PointerEvent) {
	pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	if (pointers.size === 2) {
		pinch = { distance: spanOf(), zoom };
		dragFrom = undefined;
	} else if (pointers.size === 1 && drawing3d) {
		dragFrom = { x: event.clientX, turn };
		(event.currentTarget as Element).setPointerCapture(event.pointerId);
	}
}
function pointermove(event: PointerEvent) {
	if (!pointers.has(event.pointerId)) return;
	pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	if (pinch && pointers.size === 2) {
		zoom = Math.max(1, Math.min(3, (pinch.zoom * spanOf()) / Math.max(1, pinch.distance)));
	} else if (dragFrom) {
		turn = dragFrom.turn + (event.clientX - dragFrom.x) / 140;
	}
}
function pointerup(event: PointerEvent) {
	pointers.delete(event.pointerId);
	if (pointers.size < 2) pinch = undefined;
	if (pointers.size === 0) dragFrom = undefined;
}
const resetView = () => {
	zoom = 1;
	turn = 0;
};

// ── Playing: only while the reader lets it, and only while it can be seen ────────────────────

let pictureElement = $state<HTMLElement>();
$effect(() => (pictureElement ? clock.watch(pictureElement) : undefined));
$effect(() => {
	// It starts by itself only for a reader who has not asked for less motion, and never from a
	// link that says paused. From then on the reader's own Play and Pause decide.
	if (reducedMotion.current || untrack(() => shown.values.paused) || !rest.motions?.length) return;
	untrack(() => clock.set({ ...clock.playback, playing: true }));
});
const canPlay = $derived((rest.motions?.length ?? 0) > 0);
function togglePlaying() {
	clock.set({ ...playback, playing: !playback.playing });
	if (shown.values.paused) shown.set({ paused: false });
}

const MODE_LABEL: Record<ExplainerMode, () => string> = {
	assembled: m.showcase_3d_product_browser_explain_mode_assembled,
	revealed: m.showcase_3d_product_browser_explain_mode_revealed,
	exploded: m.showcase_3d_product_browser_explain_mode_exploded,
};
const BASIS_LABEL: Record<ExplanationBasis, () => string> = {
	principle: m.showcase_3d_product_browser_explain_basis_principle,
	simplification: m.showcase_3d_product_browser_explain_basis_simplification,
	common: m.showcase_3d_product_browser_explain_basis_common,
	varies: m.showcase_3d_product_browser_explain_basis_varies,
	unresolved: m.showcase_3d_product_browser_explain_basis_unresolved,
};
const speedLabel = (speed: PlaybackSpeed) => `${speed}×`;
</script>

<div
	class="explainer"
	data-testid="explainer"
	data-subject={explainer.subject}
	data-mode={mode}
	data-step={step?.id ?? ''}
	data-element={element?.id ?? ''}
	data-backend={drawing3d ? 'webgl' : 'svg'}
	data-playing={playback.playing ? 'true' : 'false'}
	data-elapsed={playback.elapsed.toFixed(2)}
	data-zoom={zoom.toFixed(2)}
	data-turn={turn.toFixed(2)}
>
	{#if qualified && explainer.qualification}
		<p class="qualification" data-testid="explainer-qualification">
			<Badge variant={qualified.severe ? 'error' : 'warning'}>{qualified.label}</Badge>
			{explainer.qualification}
		</p>
	{/if}
	<p class="summary" data-testid="explainer-summary">{explainer.summary}</p>
	{#if getLocale() !== 'en'}
		<p class="aside">{m.showcase_3d_product_browser_explain_english_only()}</p>
	{/if}

	<div class="layout">
		<div class="visual">
			<div
				class="picture"
				class:turnable={drawing3d}
				bind:this={pictureElement}
				role="presentation"
				onpointerdown={pointerdown}
				onpointermove={pointermove}
				onpointerup={pointerup}
				onpointercancel={pointerup}
			>
				<div class="square">
					{#if !drawing3d}
						<GlyphSvg {pose} {viewBox} label={intent} />
					{/if}
					{#if wants3d && Canvas}
						<div class="canvas">
							<Canvas
								{pose}
								{viewBox}
								{turn}
								label={intent}
								maxPixelRatio={coarsePointer.current ? 1.5 : 2}
								onstatus={(status) => (canvasStatus = status)}
							/>
						</div>
					{/if}
				</div>
			</div>

			<div class="tools">
				{#if enclosed}
					<div class="group" role="group" aria-label={m.showcase_3d_product_browser_explain_mode_label()}>
						{#each EXPLAINER_MODES as option (option)}
							<Button
								variant={mode === option ? 'secondary' : 'ghost'}
								size="sm"
								aria-pressed={mode === option}
								data-mode-choice={option}
								onclick={() => shown.set({ mode: option })}
							>
								{MODE_LABEL[option]()}
							</Button>
						{/each}
					</div>
				{/if}
				<div class="group">
					{#if drawing3d}
						<IconButton
							icon="i-lucide-chevron-left"
							label={m.showcase_3d_product_browser_explain_turn_left()}
							data-view="turn-left"
							onclick={() => (turn -= Math.PI / 8)}
						/>
						<IconButton
							icon="i-lucide-chevron-right"
							label={m.showcase_3d_product_browser_explain_turn_right()}
							data-view="turn-right"
							onclick={() => (turn += Math.PI / 8)}
						/>
					{/if}
					<IconButton
						icon="i-lucide-minus"
						label={m.showcase_3d_product_browser_explain_zoom_out()}
						data-view="zoom-out"
						disabled={zoom <= 1}
						onclick={() => zoomBy(-1)}
					/>
					<IconButton
						icon="i-lucide-plus"
						label={m.showcase_3d_product_browser_explain_zoom_in()}
						data-view="zoom-in"
						disabled={zoom >= 3}
						onclick={() => zoomBy(1)}
					/>
					<IconButton
						icon="i-lucide-maximize"
						label={m.showcase_3d_product_browser_explain_view_reset()}
						data-view="reset"
						disabled={zoom === 1 && turn === 0}
						onclick={resetView}
					/>
				</div>
			</div>

			{#if canPlay}
				<div class="tools" data-testid="explainer-playback">
					<div class="group">
						<IconButton
							icon="i-lucide-rotate-ccw"
							label={m.showcase_3d_product_browser_explain_restart()}
							data-play="restart"
							onclick={restart}
						/>
						{#if explainer.steps.length > 0}
							<IconButton
								icon="i-lucide-chevron-left"
								label={m.showcase_3d_product_browser_explain_previous()}
								data-play="previous"
								onclick={() => stepBy(-1)}
							/>
						{/if}
						<IconButton
							icon={playback.playing ? 'i-lucide-pause' : 'i-lucide-play'}
							label={playback.playing
								? m.showcase_3d_product_browser_explain_pause()
								: m.showcase_3d_product_browser_explain_play()}
							variant="outline"
							data-play="toggle"
							onclick={togglePlaying}
						/>
						{#if explainer.steps.length > 0}
							<IconButton
								icon="i-lucide-chevron-right"
								label={m.showcase_3d_product_browser_explain_next()}
								data-play="next"
								onclick={() => stepBy(1)}
							/>
						{/if}
					</div>
					<div class="group" role="group" aria-label={m.showcase_3d_product_browser_explain_speed()}>
						{#each PLAYBACK_SPEEDS as speed (speed)}
							<Button
								variant={playback.speed === speed ? 'secondary' : 'ghost'}
								size="sm"
								aria-pressed={playback.speed === speed}
								data-speed={speed}
								onclick={() => clock.set({ ...playback, speed })}
							>
								{speedLabel(speed)}
							</Button>
						{/each}
					</div>
					{#if explainer.steps.length > 0}
						<Button
							variant={playback.advancing ? 'secondary' : 'ghost'}
							size="sm"
							aria-pressed={playback.advancing}
							data-play="advancing"
							onclick={() =>
								clock.set({
									...playback,
									advancing: !playback.advancing,
									...(playback.step === undefined && !playback.advancing ? { step: 0, stepElapsed: 0 } : {}),
								})}
						>
							{m.showcase_3d_product_browser_explain_advancing()}
						</Button>
					{/if}
				</div>
			{/if}
			<p class="aside">
				{drawing3d
					? m.showcase_3d_product_browser_explain_view_hint_3d()
					: m.showcase_3d_product_browser_explain_view_hint_svg()}
				{m.showcase_3d_product_browser_explain_illustrative()}
			</p>
		</div>

		<div class="text">
			{#if explainer.steps.length > 0}
				<section aria-labelledby="explainer-sequence">
					<h3 id="explainer-sequence">
						{m.showcase_3d_product_browser_explain_sequence()}{explainer.sequenceTitle
							? `: ${explainer.sequenceTitle}`
							: ''}
					</h3>
					<ol class="steps">
						<li>
							<Button
								variant={step ? 'ghost' : 'secondary'}
								size="sm"
								aria-current={step ? undefined : 'step'}
								data-step-choice=""
								onclick={() => showStep(undefined)}
							>
								{m.showcase_3d_product_browser_explain_sequence_whole()}
							</Button>
						</li>
						{#each explainer.steps as candidate, index (candidate.id)}
							<li>
								<Button
									variant={step?.id === candidate.id ? 'secondary' : 'ghost'}
									size="sm"
									aria-current={step?.id === candidate.id ? 'step' : undefined}
									data-step-choice={candidate.id}
									onclick={() => showStep(index)}
								>
									{index + 1}. {candidate.title}
								</Button>
							</li>
						{/each}
					</ol>
					<div class="step" aria-live="polite" data-testid="explainer-step">
						{#if step && playback.step !== undefined}
							<p class="position">
								{m.showcase_3d_product_browser_explain_step_position({
									position: playback.step + 1,
									count: explainer.steps.length,
								})}
							</p>
							<p>{step.text}</p>
						{:else}
							<p>{m.showcase_3d_product_browser_explain_sequence_whole_text()}</p>
						{/if}
					</div>
				</section>
			{/if}

			{#if explainer.elements.length > 0}
				<section aria-labelledby="explainer-elements">
					<h3 id="explainer-elements">{m.showcase_3d_product_browser_explain_elements()}</h3>
					<ul class="elements">
						{#each explainer.elements as candidate (candidate.id)}
							<li class:active={step?.elements.includes(candidate.id) || element?.id === candidate.id}>
								<Button
									variant={element?.id === candidate.id ? 'secondary' : 'ghost'}
									size="sm"
									aria-pressed={element?.id === candidate.id}
									data-element-choice={candidate.id}
									onclick={() => pick(candidate.id)}
								>
									{candidate.label}
								</Button>
								<p>{candidate.description}</p>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#each explainer.sections as section (section.heading)}
				<section data-basis={section.basis}>
					<h3>{section.heading}</h3>
					<p class="basis">{BASIS_LABEL[section.basis]()}</p>
					{#each section.paragraphs as paragraph (paragraph)}
						<p>{paragraph}</p>
					{/each}
				</section>
			{/each}

			{#if explainer.references.length > 0}
				<section>
					<h3>{m.showcase_3d_product_browser_explain_references()}</h3>
					<ul class="references">
						{#each explainer.references as reference (reference.url)}
							<li>
								<a href={reference.url} rel="noopener noreferrer external" target="_blank">{reference.title}</a>, {reference.publisher}
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		</div>
	</div>
</div>

<style>
	.explainer {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		color: var(--color-fg);
		font-size: var(--text-fluid-sm);
		line-height: 1.55;
	}

	.summary {
		font-size: var(--text-fluid-base);
		max-width: 70ch;
	}

	.qualification,
	.aside,
	.basis,
	.position {
		color: var(--color-muted);
	}

	.aside,
	.basis,
	.position {
		font-size: var(--text-fluid-xs);
	}

	.layout {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
	}

	.visual {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		min-width: 0;
	}

	/* The picture stands on the page's own surface, so both render backends wash towards the same colour. */
	.picture {
		width: 100%;
		border-radius: var(--radius-lg);
		background: var(--color-bg);
		overflow: hidden;
		/* A vertical swipe scrolls the explanation; everything else on the picture is the reader's. */
		touch-action: pan-y;
		user-select: none;
	}

	/* Both render backends draw into a square: the picture box they share is one. */
	.square {
		position: relative;
		height: 100%;
		max-width: 100%;
		max-height: 62dvh;
		aspect-ratio: 1;
		margin: 0 auto;
	}

	/* On a small screen the picture stays at the top while its explanation scrolls under it:
	   what is being read about stays in sight without a second, smaller picture. */
	@media (max-width: 59.98rem) {
		.visual {
			display: contents;
		}

		.picture {
			position: sticky;
			top: calc(-1 * var(--spacing-4));
			z-index: 1;
			height: min(100vw, 38dvh);
			border-radius: 0;
		}
	}

	.picture.turnable {
		cursor: grab;
	}

	.canvas {
		position: absolute;
		inset: 0;
	}

	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-1) var(--spacing-4);
	}

	.group {
		display: flex;
		align-items: center;
		gap: var(--spacing-1);
	}

	.visual > .aside {
		text-align: center;
	}

	.text {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
		min-width: 0;
	}

	section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		max-width: 70ch;
	}

	h3 {
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-heading);
		margin: 0;
	}

	ol,
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1);
	}

	.step {
		min-height: 6.5em;
	}

	.elements {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.elements li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-1);
		padding-left: var(--spacing-2);
		border-left: 2px solid transparent;
	}

	/* What is at work is marked by a rule and by the pressed button, never by colour alone. */
	.elements li.active {
		border-left-color: var(--color-primary);
	}

	.elements p {
		color: var(--color-muted);
		padding-left: var(--spacing-2);
	}

	.references {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.references a {
		color: var(--color-primary);
	}

	@media (min-width: 60rem) {
		.layout {
			display: grid;
			grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
			align-items: start;
		}

		/* The picture stays in sight while the explanation beside it is read. */
		.visual {
			position: sticky;
			top: 0;
		}
	}
</style>

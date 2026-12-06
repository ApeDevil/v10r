<script lang="ts">
// Adaptive Spatial Rendering beyond products: one canonical model (the parcel route glyphs), one
// state (the process step), one pose per frame, drawn by both render backends side by side.
// The page imports this component only once its section scrolls into view, and this component
// imports the canvas only after a probe says WebGL can run.
import type GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import type { GlyphCanvasStatus } from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import { GlyphSvg, webglAvailable } from '#lib/components/3d/glyphs/index.ts';
import { ToggleGroup } from '#lib/components/primitives/index.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { type GlyphPose, poseOf } from '#lib/glyphs/glyph-pose.ts';
import { blendPoses } from '#lib/glyphs/glyph-transition.ts';
import { GLYPH_VIEW_BOX } from '#lib/glyphs/svg-backend.ts';
import {
	PARCEL_ROUTE_GLYPHS,
	PARCEL_STEPS,
	type ParcelStep,
	parcelStepGlyph,
} from '#lib/showcases/3d/adaptive-spatial-rendering/parcel-route-glyphs.ts';
import type { SpatialCopy } from '../spatial-copy.ts';

const library = glyphLibrary(PARCEL_ROUTE_GLYPHS);
/** Each step posed once: the canonical model the two pictures are derived from. */
const poses = new Map<ParcelStep, GlyphPose>(
	PARCEL_STEPS.map((step) => [step, poseOf(library, parcelStepGlyph(step))]),
);
const restPose = (step: ParcelStep): GlyphPose => poses.get(step) ?? { solids: [] };

let { copy }: { copy: SpatialCopy } = $props();

const STEP_LABEL: Record<ParcelStep, () => string> = {
	inbound: () => copy.stepInbound,
	scanned: () => copy.stepScanned,
	stored: () => copy.stepStored,
};

/** The one state both pictures follow. */
let step = $state<ParcelStep>('inbound');
/** What is on screen: a rest pose, or a frame of the move between two. */
let frame = $state<GlyphPose>(restPose('inbound'));
let moving = $state(false);
/** Long enough to follow the parcel; a frame is computed only while it runs. */
const MOVE_MS = 700;

function moveTo(next: ParcelStep) {
	if (next === step || moving) return;
	const from = restPose(step);
	const to = restPose(next);
	step = next;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		frame = to;
		return;
	}
	moving = true;
	const started = performance.now();
	const tick = (now: number) => {
		const t = Math.min(1, (now - started) / MOVE_MS);
		// Ease in and out; t 1 is exactly the rest pose of the new step.
		frame = t < 1 ? blendPoses(from, to, t * t * (3 - 2 * t)) : to;
		if (t < 1) requestAnimationFrame(tick);
		else moving = false;
	};
	requestAnimationFrame(tick);
}

// ── WebGL: probed, then loaded; the SVG beside it never waits for it ──────────────────────────

let Canvas = $state<typeof GlyphCanvas>();
let webgl = $state<GlyphCanvasStatus | 'loading'>('loading');
let lastFrame = $state({ triangles: 0, drawCalls: 0 });

$effect(() => {
	// A comparison accepts a software rasteriser so it shows anywhere; the product browser does not.
	if (!webglAvailable({ acceptSoftware: true })) {
		webgl = 'unavailable';
		return;
	}
	import('#lib/components/3d/glyphs/GlyphCanvas.svelte').then(
		(module) => {
			Canvas = module.default;
		},
		() => {
			webgl = 'unavailable';
		},
	);
});

const label = $derived(copy.stageLabel.replace('{step}', STEP_LABEL[step]()));
</script>

<div class="demo" data-testid="parcel-route-demo" data-step={step} data-moving={moving ? '' : undefined}>
	<div class="control">
		<span>{copy.stepLabel}</span>
		<ToggleGroup
			bind:value={() => step, (value) => moveTo(PARCEL_STEPS.find((known) => known === value) ?? step)}
			size="sm"
			disabled={moving}
			items={PARCEL_STEPS.map((key) => ({ value: key, label: STEP_LABEL[key]() }))}
		/>
	</div>

	<div class="pictures">
		<figure>
			<figcaption><strong>{copy.svgHeading}</strong></figcaption>
			<div class="picture" data-testid="parcel-route-svg">
				<GlyphSvg pose={frame} viewBox={GLYPH_VIEW_BOX} {label} />
			</div>
		</figure>
		<figure>
			<figcaption>
				<strong>{copy.webglHeading}</strong>
				<span data-testid="parcel-route-webgl-status" data-status={webgl}>
					{#if webgl === 'drawing'}
						{copy.webglDrawing.replace('{triangles}', String(lastFrame.triangles)).replace('{drawCalls}', String(lastFrame.drawCalls))}
					{:else if webgl === 'context-lost'}
						{copy.webglLost}
					{:else if webgl === 'unavailable'}
						{copy.webglUnavailable}
					{/if}
				</span>
			</figcaption>
			<div class="picture" data-testid="parcel-route-webgl">
				{#if Canvas && webgl !== 'unavailable'}
					<Canvas
						pose={frame}
						viewBox={GLYPH_VIEW_BOX}
						{label}
						onstatus={(status) => (webgl = status)}
						onframe={(drawn) => (lastFrame = drawn)}
					/>
				{/if}
			</div>
		</figure>
	</div>
	<p class="note">{copy.note}</p>
</div>

<style>
	.demo {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.control {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-3);
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.pictures {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: var(--spacing-4);
	}

	figure {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		margin: 0;
	}

	figcaption {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--spacing-2);
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.picture {
		aspect-ratio: 1;
		max-width: 22rem;
		width: 100%;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-bg);
	}

	.note {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
		max-width: 70ch;
	}
</style>

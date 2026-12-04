<script lang="ts">
import { untrack } from 'svelte';
import type GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import { GlyphSvg } from '#lib/components/3d/glyphs/index.ts';
import { MotionClock } from '#lib/components/3d/glyphs/motion-clock.state.svelte.ts';
import { Button, Select, Slider, Switch, ToggleGroup } from '#lib/components/primitives/index.ts';
import type { GlyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { atDetail } from '#lib/glyphs/glyph-detail.ts';
import type { GlyphLook } from '#lib/glyphs/glyph-look.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphLayout, layoutPose } from '#lib/glyphs/glyph-transition.ts';
import { pictureOffset } from '#lib/glyphs/isometric-projection.ts';
import { beatsAt, layoutInMotion, MOTION_TIMINGS, movesUnder } from '#lib/glyphs/motion-schedule.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import * as m from '#lib/paraglide/messages.js';
import { childClasses, type ProductClass } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import type { DetailChoice } from '#lib/showcases/3d/product-browser/look-settings.ts';
import {
	MOTION_RANGES,
	MOTION_VARIANT_IDS,
	MOTION_VARIANTS,
	type MotionSettings,
	motionFromQuery,
	policyOf,
	queryOfMotion,
	STANDARD_VARIANT,
	variantOf,
} from '#lib/showcases/3d/product-browser/motion-settings.ts';

interface Props {
	classes: readonly ProductClass[];
	library: GlyphLibrary;
	look: GlyphLook;
	stage: 'light' | 'dark';
	grayscale: boolean;
	detail: DetailChoice;
	/** The WebGL backend, once the page has loaded it. */
	Canvas?: typeof GlyphCanvas;
	/** The page's query: `?motion=c&fan=150&moment=1.2` opens the section on that motion at that moment. */
	query: Pick<URLSearchParams, 'get'>;
}

let { classes, library, look, stage, grayscale, detail, Canvas, query }: Props = $props();

// svelte-ignore state_referenced_locally
const parents = classes.filter((productClass) => childClasses(classes, productClass.id).length > 0);
// svelte-ignore state_referenced_locally
let parentId = $state(
	(
		parents.find((productClass) => productClass.id === query.get('of')) ??
		parents.find((productClass) => productClass.id === 'heat-pump') ??
		parents[0]
	).id,
);
// svelte-ignore state_referenced_locally
let settings = $state<MotionSettings>(motionFromQuery(query));
const policy = $derived(policyOf(settings));
const variant = $derived(variantOf(settings));

// svelte-ignore state_referenced_locally
const askedMoment = Number(query.get('moment') ?? Number.NaN);
/** Paused, the stage shows the moment the slider names: the same pure schedule, asked for one time. */
let paused = $state(Number.isFinite(askedMoment));
let moment = $state([Number.isFinite(askedMoment) ? Math.min(300, Math.max(0, Math.round(askedMoment * 10))) : 0]);
let attendedId = $state('');

const SLOT = 1.6;
const HEIGHT = 1.9;
const shown = $derived.by(() => {
	const parent = classes.find((productClass) => productClass.id === parentId) ?? parents[0];
	const children = childClasses(classes, parent.id);
	const width = Math.max(children.length, 2) * SLOT;
	const layout: GlyphLayout = {
		items: children.map((child, index) => ({
			key: child.id,
			pose: atDetail(poseOf(library, child.glyph), detail === 'compact' ? 'compact' : 'full'),
			slot: { origin: pictureOffset((index - (children.length - 1) / 2) * SLOT, 0.1), scale: 1 },
		})),
	};
	const viewBox = [-width / 2, -HEIGHT / 2, width, HEIGHT].map((value) => Math.round(value * SVG_UNITS)).join(' ');
	return { parent, children, layout, viewBox, aspect: width / HEIGHT };
});
/** The glyphs that have something to show under the policy, in the order they stand. */
const keys = $derived(shown.layout.items.filter((item) => movesUnder(item.pose, policy)).map((item) => item.key));

const clock = new MotionClock();
let stageElement = $state<HTMLElement>();
$effect(() => (stageElement ? clock.watch(stageElement) : undefined));
$effect(() => {
	if (paused) return;
	const [running, moving, attended] = [policy, keys, attendedId];
	untrack(() => {
		clock.run(running, moving);
		clock.attend(attended || undefined);
	});
	return () => clock.halt();
});
$effect(() => {
	// Someone who asked their system for less motion opens the section paused, and may start it.
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) paused = true;
});

const beats = $derived(
	paused
		? beatsAt(policy, keys, moment[0] / 10, attendedId ? { key: attendedId, since: 0 } : undefined).beats
		: clock.beats,
);
const pose = $derived(layoutPose(layoutInMotion(shown.layout, beats, policy)));

const link = $derived.by(() => {
	const asked = queryOfMotion(settings);
	if (parentId !== 'heat-pump') asked.set('of', parentId);
	if (paused) asked.set('moment', String(moment[0] / 10));
	return `?${asked}#motion-title`;
});

// ── What it costs, measured here ─────────────────────────────────────────────────────────────

let webgl = $state.raw({ frames: 0, triangles: 0, drawCalls: 0, buffers: 0 });
/** Counted apart from what is shown, so a frame does not depend on the count it updates. */
let webglFrames = 0;
let measured = $state.raw({ rate: 0, costMs: 0, pictures: 0, sleeps: 0, sleptSeconds: 0 });
const pictureTimes: number[] = [];
let measuredAt = 0;
$effect(() => {
	void clock.beats;
	const now = performance.now();
	pictureTimes.push(now);
	while (pictureTimes.length > 0 && pictureTimes[0] < now - 1000) pictureTimes.shift();
	// Read a few times a second, and once more when the stage comes to rest.
	if (now - measuredAt < 400 && clock.beats.length > 0) return;
	measuredAt = now;
	measured = {
		rate: clock.beats.length > 0 ? pictureTimes.length : 0,
		costMs: clock.counts.lastPictureMs,
		pictures: clock.counts.pictures,
		sleeps: clock.counts.sleeps,
		sleptSeconds: clock.counts.sleptMs / 1000,
	};
});

type NumericKey = keyof typeof MOTION_RANGES;
const rangeOf = (key: NumericKey) => MOTION_RANGES[key];
const SLIDERS: { key: NumericKey; label: () => string; unit: string; scale?: number; when?: () => boolean }[] = [
	{ key: 'amplitude', label: m.showcase_3d_product_browser_motion_amplitude, unit: '°', when: () => settings.ambient },
	{
		key: 'swing',
		label: m.showcase_3d_product_browser_motion_swing,
		unit: 's',
		when: () => settings.ambient && (settings.timing === 'continuous' || !settings.glance),
	},
	{ key: 'fan', label: m.showcase_3d_product_browser_motion_fan, unit: '%', when: () => settings.functional },
	{ key: 'flow', label: m.showcase_3d_product_browser_motion_flow, unit: '%', when: () => settings.functional },
	{ key: 'pulse', label: m.showcase_3d_product_browser_motion_pulse, unit: '%', when: () => settings.functional },
	{
		key: 'active',
		label: m.showcase_3d_product_browser_motion_active,
		unit: 's',
		scale: 10,
		when: () => settings.timing === 'intermittent',
	},
	{
		key: 'rest',
		label: m.showcase_3d_product_browser_motion_rest,
		unit: 's',
		when: () => settings.timing === 'intermittent',
	},
	{
		key: 'most',
		label: m.showcase_3d_product_browser_motion_most,
		unit: '',
		when: () => settings.timing === 'intermittent',
	},
	{
		key: 'lull',
		label: m.showcase_3d_product_browser_motion_lull,
		unit: 's',
		when: () => settings.timing === 'intermittent',
	},
	{ key: 'rate', label: m.showcase_3d_product_browser_motion_rate, unit: '' },
];
const VARIANT_LABEL = {
	a: m.showcase_3d_product_browser_motion_variant_a,
	b: m.showcase_3d_product_browser_motion_variant_b,
	c: m.showcase_3d_product_browser_motion_variant_c,
	d: m.showcase_3d_product_browser_motion_variant_d,
	e: m.showcase_3d_product_browser_motion_variant_e,
};
const TIMING_LABEL = {
	continuous: m.showcase_3d_product_browser_motion_timing_continuous,
	intermittent: m.showcase_3d_product_browser_motion_timing_intermittent,
	attention: m.showcase_3d_product_browser_motion_timing_attention,
};
const stageLabel = $derived(m.showcase_3d_product_browser_motion_stage_label({ parent: shown.parent.label }));
</script>

<section class="section" aria-labelledby="motion-title" data-testid="motion-section">
	<h2 id="motion-title">{m.showcase_3d_product_browser_motion_title()}</h2>
	<p class="lede">{m.showcase_3d_product_browser_motion_description()}</p>

	<div class="controls">
		<div class="control" role="group" aria-labelledby="motion-variant-label">
			<span id="motion-variant-label">{m.showcase_3d_product_browser_motion_variant_label()}</span>
			<ToggleGroup
				bind:value={
					() => variant ?? '',
					(value) => {
						const known = MOTION_VARIANT_IDS.find((id) => id === value);
						if (known) settings = { ...MOTION_VARIANTS[known] };
					}
				}
				size="sm"
				items={MOTION_VARIANT_IDS.map((id) => ({ value: id, label: VARIANT_LABEL[id]() }))}
			/>
		</div>
		<div class="control" role="group" aria-labelledby="motion-timing-label">
			<span id="motion-timing-label">{m.showcase_3d_product_browser_motion_timing_label()}</span>
			<ToggleGroup
				bind:value={
					() => settings.timing,
					(value) => (settings.timing = MOTION_TIMINGS.find((known) => known === value) ?? settings.timing)
				}
				size="sm"
				items={MOTION_TIMINGS.map((timing) => ({ value: timing, label: TIMING_LABEL[timing]() }))}
			/>
		</div>
		<Switch bind:checked={settings.ambient} label={m.showcase_3d_product_browser_motion_ambient()} size="sm" />
		<Switch bind:checked={settings.functional} label={m.showcase_3d_product_browser_motion_functional()} size="sm" />
		<Switch bind:checked={settings.glance} label={m.showcase_3d_product_browser_motion_glance()} size="sm" />
		<Switch bind:checked={settings.reversed} label={m.showcase_3d_product_browser_motion_reversed()} size="sm" />
	</div>

	<div class="sliders" data-testid="motion-sliders">
		{#each SLIDERS as slider (slider.key)}
			<div class="control">
				<span>
					{slider.label()}
					<strong>{settings[slider.key] / (slider.scale ?? 1)} {slider.unit}</strong>
				</span>
				<Slider
					bind:value={() => [settings[slider.key]], ([value]) => (settings[slider.key] = value)}
					min={rangeOf(slider.key)[0]}
					max={rangeOf(slider.key)[1]}
					disabled={slider.when ? !slider.when() : false}
					label={slider.label()}
				/>
			</div>
		{/each}
	</div>

	<div class="controls">
		<label class="control">
			<span>{m.showcase_3d_product_browser_family_class_label()}</span>
			<Select
				bind:value={parentId}
				options={parents.map((productClass) => ({ value: productClass.id, label: productClass.label }))}
				aria-label={m.showcase_3d_product_browser_family_class_label()}
			/>
		</label>
		<label class="control">
			<span>{m.showcase_3d_product_browser_motion_attended_label()}</span>
			<Select
				bind:value={attendedId}
				options={[
					{ value: '', label: m.showcase_3d_product_browser_motion_attended_none() },
					...shown.children.map((child) => ({ value: child.id, label: child.label })),
				]}
				aria-label={m.showcase_3d_product_browser_motion_attended_label()}
			/>
		</label>
		<Switch bind:checked={paused} label={m.showcase_3d_product_browser_motion_pause()} size="sm" />
		<div class="control grow">
			<span>{m.showcase_3d_product_browser_motion_moment()} <strong>{(moment[0] / 10).toFixed(1)} s</strong></span>
			<Slider
				bind:value={moment}
				min={0}
				max={300}
				disabled={!paused}
				label={m.showcase_3d_product_browser_motion_moment()}
			/>
		</div>
	</div>

	<div class="controls">
		<Button
			variant="secondary"
			size="sm"
			onclick={() => (settings = { ...MOTION_VARIANTS[STANDARD_VARIANT] })}
		>
			{m.showcase_3d_product_browser_look_reset()}
		</Button>
		<a class="settings-link" href={link} data-testid="motion-link">{m.showcase_3d_product_browser_look_link()}</a>
	</div>

	<div
		class="stages"
		class:grayscale
		bind:this={stageElement}
		data-testid="motion-stages"
		data-beats={beats.map((beat) => beat.key).join(' ')}
	>
		<figure class="stage-figure">
			<figcaption><strong>{m.showcase_3d_product_browser_svg_heading()}</strong></figcaption>
			<div class="stage-scroll">
				<div class="stage" data-stage={stage} data-testid="motion-svg" style:aspect-ratio={shown.aspect}>
					<GlyphSvg {pose} viewBox={shown.viewBox} {look} label={stageLabel} />
				</div>
			</div>
		</figure>
		{#if Canvas}
			<figure class="stage-figure">
				<figcaption><strong>{m.showcase_3d_product_browser_webgl_heading()}</strong></figcaption>
				<div class="stage-scroll">
					<div class="stage" data-stage={stage} data-testid="motion-webgl" style:aspect-ratio={shown.aspect}>
						<Canvas
							{pose}
							viewBox={shown.viewBox}
							{look}
							surface={stage}
							label={stageLabel}
							onframe={(drawn) => (webgl = { frames: ++webglFrames, ...drawn })}
						/>
					</div>
				</div>
			</figure>
		{/if}
	</div>

	<dl class="measured" data-testid="motion-measured" aria-label={m.showcase_3d_product_browser_motion_diag_title()}>
		<dt>{m.showcase_3d_product_browser_motion_diag_active()}</dt>
		<dd data-testid="motion-active">{beats.length}</dd>
		<dt>{m.showcase_3d_product_browser_motion_diag_rate()}</dt>
		<dd>{measured.rate}</dd>
		<dt>{m.showcase_3d_product_browser_motion_diag_cost()}</dt>
		<dd>{measured.costMs.toFixed(1)} ms</dd>
		<dt>{m.showcase_3d_product_browser_motion_diag_pictures()}</dt>
		<dd data-testid="motion-pictures">{measured.pictures}</dd>
		<dt>{m.showcase_3d_product_browser_motion_diag_sleeps()}</dt>
		<dd>{measured.sleeps} · {measured.sleptSeconds.toFixed(1)} s</dd>
		<dt>{m.showcase_3d_product_browser_motion_diag_webgl()}</dt>
		<dd
			data-testid="motion-webgl-counts"
			data-frames={webgl.frames}
			data-draw-calls={webgl.drawCalls}
			data-buffers={webgl.buffers}
		>
			{webgl.frames} · {webgl.triangles} · {webgl.drawCalls} · {webgl.buffers}
		</dd>
	</dl>
</section>

<style>
	.section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	h2 {
		font-size: var(--text-fluid-xl);
		color: var(--color-heading);
	}

	.lede {
		color: var(--color-muted);
		max-width: 70ch;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--spacing-4);
	}

	.control {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	.control.grow {
		flex: 1 1 14rem;
	}

	.sliders {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
		gap: var(--spacing-4);
	}

	.sliders strong,
	.control strong {
		color: var(--color-heading);
		font-variant-numeric: tabular-nums;
	}

	.settings-link {
		color: var(--color-primary);
		font-size: var(--text-fluid-sm);
	}

	.grayscale :global(svg),
	.grayscale :global(canvas) {
		filter: grayscale(1);
	}

	.stages {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	.stage-figure {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		margin: 0;
	}

	figcaption {
		font-size: var(--text-fluid-sm);
		color: var(--color-heading);
	}

	.stage-scroll {
		overflow-x: auto;
		border-radius: var(--radius-lg);
		border: 1px solid var(--color-border);
	}

	.stage {
		min-width: 36rem;
	}

	[data-stage='light'] {
		background: var(--glyph-stage-light);
		--glyph-wash: var(--glyph-stage-light);
		--glyph-ground: var(--glyph-ground-day);
		--glyph-groundwater: var(--glyph-groundwater-day);
		--glyph-wall: var(--glyph-wall-day);
		--glyph-floor: var(--glyph-floor-day);
	}

	[data-stage='dark'] {
		background: var(--glyph-stage-dark);
		--glyph-wash: var(--glyph-stage-dark);
		--glyph-ground: var(--glyph-ground-night);
		--glyph-groundwater: var(--glyph-groundwater-night);
		--glyph-wall: var(--glyph-wall-night);
		--glyph-floor: var(--glyph-floor-night);
	}

	.measured {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--spacing-1) var(--spacing-4);
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.measured dd {
		margin: 0;
		color: var(--color-heading);
		font-variant-numeric: tabular-nums;
	}
</style>

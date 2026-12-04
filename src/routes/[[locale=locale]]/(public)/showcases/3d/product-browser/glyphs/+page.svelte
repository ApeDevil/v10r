<script lang="ts">
import type GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import type { GlyphCanvasStatus } from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import { GlyphSvg, webglAvailable } from '#lib/components/3d/glyphs/index.ts';
import { Alert, Card } from '#lib/components/composites/index.ts';
import { BackLink, PageHeader, ShowcaseDocs } from '#lib/components/index.ts';
import { Badge, Button, Select, Slider, Switch, ToggleGroup } from '#lib/components/primitives/index.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { atDetail, detailAt } from '#lib/glyphs/glyph-detail.ts';
import { type GlyphPose, poseOf } from '#lib/glyphs/glyph-pose.ts';
import { type GlyphLayout, glyphCorrespondence, layoutFrame } from '#lib/glyphs/glyph-transition.ts';
import { paintOrder, pictureOffset } from '#lib/glyphs/isometric-projection.ts';
import { GLYPH_VIEW_BOX, SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import * as m from '#lib/paraglide/messages.js';
import { childClasses, type DepictionStatus } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import {
	CONTRAST_LIMIT,
	DEFAULT_VARIANT,
	DETAIL_CHOICES,
	type DetailChoice,
	type GlyphFamily,
	LOOK_VARIANTS,
	type LookSettings,
	type LookVariant,
	lookOf,
	queryOf,
	settingsFromQuery,
	TRANSPARENCIES,
	type Transparency,
} from '#lib/showcases/3d/product-browser/look-settings.ts';
import { page } from '$app/state';

let { data } = $props();

// The sheet's glyphs and classes do not change while it is open: read once, on purpose.
// svelte-ignore state_referenced_locally
const { glyphs, baseline, classes } = data;
const asked = page.url.searchParams;
const libraries = { 'phase-2': glyphLibrary(baseline), refined: glyphLibrary(glyphs) };

// ── The look under review ────────────────────────────────────────────────────────────────────

// `?variant=…&wall=…` opens the sheet on one look, so what a reviewer saw can be shown again.
const opened = settingsFromQuery(asked);
let variant = $state<LookVariant>(opened.variant);
let settings = $state<LookSettings>({ ...opened.settings });
const look = $derived(lookOf(settings));
const library = $derived(libraries[settings.family]);
const link = $derived(`?${queryOf(variant, settings)}`);

function choose(next: LookVariant) {
	variant = next;
	settings = { ...LOOK_VARIANTS[next] };
}

/** Every glyph of a family, posed once per family. */
const posed = (family: GlyphFamily) =>
	new Map<string, GlyphPose>([...libraries[family].keys()].map((id) => [id, poseOf(libraries[family], id)]));
const poses = $derived(posed(settings.family));
/**
 * A glyph as it is drawn `side` CSS pixels across: with the detail that size gets, unless the
 * sheet is told to draw everything compact or everything in full.
 */
const poseOfGlyph = (id: string, side: number): GlyphPose =>
	atDetail(poses.get(id) ?? { solids: [] }, settings.detail === 'auto' ? detailAt(side) : settings.detail);
/** The stages of this sheet are large: a glyph on them is far above the size where detail is left out. */
const STAGE_SIDE = 240;

const VARIANT_LABEL: Record<LookVariant, () => string> = {
	a: m.showcase_3d_product_browser_variant_a,
	b: m.showcase_3d_product_browser_variant_b,
	c: m.showcase_3d_product_browser_variant_c,
	d: m.showcase_3d_product_browser_variant_d,
};
const DETAIL_LABEL: Record<DetailChoice, () => string> = {
	auto: m.showcase_3d_product_browser_detail_auto,
	full: m.showcase_3d_product_browser_detail_full,
	compact: m.showcase_3d_product_browser_detail_compact,
};
const TRANSPARENCY_LABEL: Record<Transparency, () => string> = {
	none: m.showcase_3d_product_browser_transparency_none,
	simulated: m.showcase_3d_product_browser_transparency_simulated,
	true: m.showcase_3d_product_browser_transparency_true,
	hybrid: m.showcase_3d_product_browser_transparency_hybrid,
};
type NumericSetting = {
	[Key in keyof LookSettings]: LookSettings[Key] extends number ? Key : never;
}[keyof LookSettings];
const LOOK_SLIDERS: { key: NumericSetting; label: () => string; max: number; context: boolean }[] = [
	{ key: 'ground', label: m.showcase_3d_product_browser_look_ground, max: 100, context: true },
	{ key: 'floor', label: m.showcase_3d_product_browser_look_floor, max: 100, context: true },
	{ key: 'wall', label: m.showcase_3d_product_browser_look_wall, max: 100, context: true },
	{ key: 'water', label: m.showcase_3d_product_browser_look_water, max: 100, context: true },
	{ key: 'contextWash', label: m.showcase_3d_product_browser_look_context_wash, max: 100, context: true },
	{
		key: 'contextContrast',
		label: m.showcase_3d_product_browser_look_context_contrast,
		max: CONTRAST_LIMIT,
		context: true,
	},
	{
		key: 'subjectContrast',
		label: m.showcase_3d_product_browser_look_subject_contrast,
		max: CONTRAST_LIMIT,
		context: false,
	},
	{ key: 'emphasis', label: m.showcase_3d_product_browser_look_emphasis, max: 60, context: false },
];

const PREVIEW_SIZES = ['48', '72', '96', '128', '160'];
const STAGES = ['light', 'dark'] as const;
type Stage = (typeof STAGES)[number];

let previewSize = $state('96');
let stage = $state<Stage>(asked.get('stage') === 'dark' ? 'dark' : 'light');
let grayscale = $state(asked.get('gray') === '1');

const DEPICTION_LABEL: Record<DepictionStatus, () => string> = {
	settled: m.showcase_3d_product_browser_depiction_settled,
	provisional: m.showcase_3d_product_browser_depiction_provisional,
	unresolved: m.showcase_3d_product_browser_depiction_unresolved,
};
const DEPICTION_VARIANT = { settled: 'success', provisional: 'warning', unresolved: 'error' } as const;

// ── Unfolding a class into its children ──────────────────────────────────────────────────────

const parents = classes.filter((productClass) => childClasses(classes, productClass.id).length > 0);
// `?class=…&at=…` opens the sheet on one moment of one unfold, so a frame can be linked and compared.
const askedAt = Number(asked.get('at') ?? 100);
let parentId = $state(parents.find((productClass) => productClass.id === asked.get('class'))?.id ?? parents[0].id);
/** Position in the unfold, 0–100: the parent alone, to its children side by side. */
let progress = $state([Number.isFinite(askedAt) ? Math.min(100, Math.max(0, Math.round(askedAt))) : 100]);
let turnDegrees = $state([0]);

/** Picture units between two children on the stage, and the stage's height. */
const SLOT = 1.6;
const STAGE_HEIGHT = 2.4;

const family = $derived.by(() => {
	const parent = classes.find((productClass) => productClass.id === parentId) ?? parents[0];
	const children = childClasses(classes, parent.id);
	const width = Math.max(children.length, 2) * SLOT;
	const parentPose = poseOfGlyph(parent.glyph, STAGE_SIDE);
	const before: GlyphLayout = {
		items: [{ key: parent.id, pose: parentPose, slot: { origin: pictureOffset(0, 0.2), scale: 1 } }],
	};
	const after: GlyphLayout = {
		items: [
			// Recede: the parent steps back to where an ancestor trail would hold it.
			{
				key: parent.id,
				pose: poseOfGlyph(parent.glyph, STAGE_SIDE * 0.32),
				slot: { origin: pictureOffset(0, -0.85), scale: 0.32 },
			},
			...children.map((child, index) => ({
				key: child.id,
				pose: poseOfGlyph(child.glyph, STAGE_SIDE),
				slot: { origin: pictureOffset((index - (children.length - 1) / 2) * SLOT, 0.2), scale: 1 },
				emerges: { from: parent.id, continues: glyphCorrespondence(library, parent.glyph, child.glyph) },
			})),
		],
	};
	const viewBox = [-width / 2, -STAGE_HEIGHT / 2, width, STAGE_HEIGHT]
		.map((value) => Math.round(value * SVG_UNITS))
		.join(' ');
	return { parent, children, before, after, viewBox, aspect: width / STAGE_HEIGHT };
});

/** The same children in each of the four directions, settled: what the variants are compared on. */
const directions = $derived(
	(Object.keys(LOOK_VARIANTS) as LookVariant[]).map((key) => {
		const preset = LOOK_VARIANTS[key];
		const drawn = posed(preset.family);
		return {
			key,
			look: lookOf(preset),
			pose: layoutFrame(
				{
					items: family.children.map((child, index) => ({
						key: child.id,
						pose: drawn.get(child.glyph) ?? { solids: [] },
						slot: { origin: pictureOffset((index - (family.children.length - 1) / 2) * SLOT, 0), scale: 1 },
					})),
				},
				{ items: [] },
				0,
			),
		};
	}),
);
const DIRECTIONS_HEIGHT = 1.5;
const directionsViewBox = $derived(
	[
		(-Math.max(family.children.length, 2) * SLOT) / 2,
		-DIRECTIONS_HEIGHT / 2,
		Math.max(family.children.length, 2) * SLOT,
		DIRECTIONS_HEIGHT,
	]
		.map((value) => Math.round(value * SVG_UNITS))
		.join(' '),
);
const frame = $derived(layoutFrame(family.before, family.after, progress[0] / 100));
// A structural transition runs in the fixed view: turning would show the depth layers it uses.
const structural = $derived(progress[0] > 0 && progress[0] < 100);
const unordered = $derived(paintOrder(frame).unordered);

let playing = $state(false);
/** Slow on purpose: a specimen sheet is for looking. The browser itself will run 250–400 ms. */
const PLAY_MS = 1400;

function play() {
	if (playing) return;
	const from = progress[0] >= 50 ? 100 : 0;
	const to = 100 - from;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		progress = [to];
		return;
	}
	playing = true;
	const started = performance.now();
	const step = (now: number) => {
		const elapsed = Math.min(1, (now - started) / PLAY_MS);
		progress = [Math.round(from + (to - from) * elapsed)];
		if (elapsed < 1) requestAnimationFrame(step);
		else playing = false;
	};
	requestAnimationFrame(step);
}

// ── The WebGL backend, loaded only after a successful probe ──────────────────────────────────

let Canvas = $state<typeof GlyphCanvas>();
let webgl = $state<GlyphCanvasStatus | 'loading'>('loading');
let lastFrame = $state({ triangles: 0, drawCalls: 0 });

$effect(() => {
	// A sheet for comparing backends accepts a software rasteriser; the browser itself will not.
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

// ── One glyph at every size ──────────────────────────────────────────────────────────────────

let ladderGlyph = $state('air-source');
const LADDER_ROWS: { stage: Stage; grayscale: boolean; label: () => string }[] = [
	{ stage: 'light', grayscale: false, label: m.showcase_3d_product_browser_stage_light },
	{ stage: 'dark', grayscale: false, label: m.showcase_3d_product_browser_stage_dark },
	{ stage: 'light', grayscale: true, label: m.showcase_3d_product_browser_grayscale },
];
</script>

<div class="page">
	<PageHeader
		title={m.showcase_3d_product_browser_lab_title()}
		description={m.showcase_3d_product_browser_lab_description()}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_breadcrumb(), href: '/showcases/3d' },
			{ label: m.showcase_3d_product_browser_breadcrumb(), href: '/showcases/3d/product-browser' },
			{ label: m.showcase_3d_product_browser_lab_breadcrumb() },
		]}
	>
		<ShowcaseDocs />
	</PageHeader>

	<Alert
		variant="warning"
		title={m.showcase_3d_product_browser_illustrative_title()}
		description={m.showcase_3d_product_browser_illustrative_body()}
	/>

	<section class="section" aria-labelledby="look-title">
		<h2 id="look-title">{m.showcase_3d_product_browser_look_title()}</h2>
		<p class="lede">{m.showcase_3d_product_browser_look_description()}</p>

		<div class="controls">
			<div class="control" role="group" aria-labelledby="variant-label">
				<span id="variant-label">{m.showcase_3d_product_browser_variant_label()}</span>
				<ToggleGroup
					bind:value={() => variant, (value) => choose(value in LOOK_VARIANTS ? (value as LookVariant) : variant)}
					size="sm"
					items={(Object.keys(LOOK_VARIANTS) as LookVariant[]).map((key) => ({ value: key, label: VARIANT_LABEL[key]() }))}
				/>
			</div>
			<div class="control" role="group" aria-labelledby="transparency-label">
				<span id="transparency-label">{m.showcase_3d_product_browser_transparency_label()}</span>
				<ToggleGroup
					bind:value={
						() => settings.transparency,
						(value) => (settings.transparency = TRANSPARENCIES.find((known) => known === value) ?? settings.transparency)
					}
					size="sm"
					items={TRANSPARENCIES.map((key) => ({ value: key, label: TRANSPARENCY_LABEL[key]() }))}
				/>
			</div>
			<div class="control" role="group" aria-labelledby="detail-label">
				<span id="detail-label">{m.showcase_3d_product_browser_detail_label()}</span>
				<ToggleGroup
					bind:value={
						() => settings.detail,
						(value) => (settings.detail = DETAIL_CHOICES.find((known) => known === value) ?? settings.detail)
					}
					size="sm"
					items={DETAIL_CHOICES.map((key) => ({ value: key, label: DETAIL_LABEL[key]() }))}
				/>
			</div>
			<div class="control" role="group" aria-labelledby="stage-label">
				<span id="stage-label">{m.showcase_3d_product_browser_stage_choice_label()}</span>
				<ToggleGroup
					bind:value={() => stage, (value) => (stage = value === 'dark' ? 'dark' : 'light')}
					size="sm"
					items={[
						{ value: 'light', label: m.showcase_3d_product_browser_stage_light() },
						{ value: 'dark', label: m.showcase_3d_product_browser_stage_dark() },
					]}
				/>
			</div>
			<Switch bind:checked={grayscale} label={m.showcase_3d_product_browser_grayscale()} size="sm" />
		</div>

		<div class="sliders" data-testid="look-sliders">
			{#each LOOK_SLIDERS as slider (slider.key)}
				<div class="control">
					<span>{slider.label()} <strong>{settings[slider.key]} %</strong></span>
					<Slider
						bind:value={() => [settings[slider.key]], ([value]) => (settings[slider.key] = value)}
						min={0}
						max={slider.max}
						disabled={slider.context && settings.transparency === 'none'}
						label={slider.label()}
					/>
				</div>
			{/each}
		</div>

		<div class="controls">
			<Button variant="secondary" size="sm" onclick={() => choose(DEFAULT_VARIANT)}>
				{m.showcase_3d_product_browser_look_reset()}
			</Button>
			<a class="settings-link" href={link} data-testid="look-link">{m.showcase_3d_product_browser_look_link()}</a>
		</div>
	</section>

	<section class="section" aria-labelledby="family-title">
		<h2 id="family-title">{m.showcase_3d_product_browser_family_title()}</h2>
		<p class="lede">{m.showcase_3d_product_browser_family_description()}</p>

		<div class="controls">
			<label class="control">
				<span>{m.showcase_3d_product_browser_family_class_label()}</span>
				<Select
					bind:value={parentId}
					options={parents.map((productClass) => ({ value: productClass.id, label: productClass.label }))}
					aria-label={m.showcase_3d_product_browser_family_class_label()}
				/>
			</label>
			<div class="control grow">
				<span id="unfold-progress-label">{m.showcase_3d_product_browser_family_progress_label()}</span>
				<Slider bind:value={progress} min={0} max={100} label={m.showcase_3d_product_browser_family_progress_label()} />
			</div>
			<Button variant="secondary" size="sm" onclick={play} disabled={playing}>
				{progress[0] >= 50 ? m.showcase_3d_product_browser_play_collapse() : m.showcase_3d_product_browser_play_unfold()}
			</Button>
		</div>

		<div class="stages" class:grayscale>
			<figure class="stage-figure">
				<figcaption>
					<strong>{m.showcase_3d_product_browser_svg_heading()}</strong>
					<span data-testid="unordered-pairs">{m.showcase_3d_product_browser_unordered({ count: unordered })}</span>
				</figcaption>
				<div class="stage-scroll">
					<div class="stage" data-stage={stage} data-testid="stage-svg" style:aspect-ratio={family.aspect}>
						<GlyphSvg
							pose={frame}
							viewBox={family.viewBox}
							{look}
							label={m.showcase_3d_product_browser_stage_label({ parent: family.parent.label })}
						/>
					</div>
				</div>
			</figure>

			<figure class="stage-figure">
				<figcaption>
					<strong>{m.showcase_3d_product_browser_webgl_heading()}</strong>
					<span data-testid="webgl-status" data-status={webgl}>
						{#if webgl === 'drawing'}
							{m.showcase_3d_product_browser_webgl_drawing(lastFrame)}
						{:else if webgl === 'context-lost'}
							{m.showcase_3d_product_browser_webgl_lost()}
						{:else if webgl === 'unavailable'}
							{m.showcase_3d_product_browser_webgl_unavailable()}
						{/if}
					</span>
				</figcaption>
				<div class="stage-scroll">
					<div class="stage" data-stage={stage} data-testid="stage-webgl" style:aspect-ratio={family.aspect}>
						{#if Canvas && webgl !== 'unavailable'}
							<Canvas
								pose={frame}
								viewBox={family.viewBox}
								{look}
								surface={stage}
								turn={structural ? 0 : (turnDegrees[0] * Math.PI) / 180}
								label={m.showcase_3d_product_browser_stage_label({ parent: family.parent.label })}
								onstatus={(status) => (webgl = status)}
								onframe={(drawn) => (lastFrame = drawn)}
							/>
						{/if}
					</div>
				</div>
				<div class="control turn">
					<span>{m.showcase_3d_product_browser_turn_label()}</span>
					<Slider bind:value={turnDegrees} min={-45} max={45} disabled={structural} label={m.showcase_3d_product_browser_turn_label()} />
				</div>
			</figure>
		</div>
	</section>

	<section class="section" aria-labelledby="directions-title">
		<h2 id="directions-title">{m.showcase_3d_product_browser_directions_title()}</h2>
		<p class="lede">{m.showcase_3d_product_browser_directions_description()}</p>
		<div class="directions" class:grayscale data-testid="directions">
			{#each directions as direction (direction.key)}
				<figure class="stage-figure">
					<figcaption><strong>{VARIANT_LABEL[direction.key]()}</strong></figcaption>
					<div class="stage-scroll">
						<div class="stage" data-stage={stage} data-direction={direction.key}>
							<GlyphSvg pose={direction.pose} viewBox={directionsViewBox} look={direction.look} />
						</div>
					</div>
				</figure>
			{/each}
		</div>
	</section>

	<section class="section" aria-labelledby="glyphs-title">
		<h2 id="glyphs-title">{m.showcase_3d_product_browser_glyphs_title()}</h2>

		<div class="controls">
			<div class="control" role="group" aria-labelledby="preview-size-label">
				<span id="preview-size-label">{m.showcase_3d_product_browser_size_label()}</span>
				<ToggleGroup
					bind:value={() => previewSize, (value) => (previewSize = value || previewSize)}
					size="sm"
					items={PREVIEW_SIZES.map((size) => ({ value: size, label: `${size} px` }))}
				/>
			</div>
		</div>

		<div class="specimens" class:grayscale>
			{#each data.specimens as specimen (specimen.id)}
				<Card class="specimen">
					<div class="specimen-body" data-testid="specimen" data-glyph={specimen.id}>
						<div class="preview" data-stage={stage} style:width="{previewSize}px" style:height="{previewSize}px">
							<GlyphSvg pose={poseOfGlyph(specimen.id, Number(previewSize))} viewBox={GLYPH_VIEW_BOX} {look} />
						</div>
						<div class="facts">
							<h3>
								<code>{specimen.id}</code>
								<Badge variant="secondary">{specimen.level}</Badge>
							</h3>
							<p class="intent">{library.get(specimen.id)?.intent}</p>

							<dl>
								<dt>{m.showcase_3d_product_browser_glyph_classes()}</dt>
								<dd>
									{#each specimen.classes as productClass (productClass.id)}
										<span class="class">
											<code title={productClass.note}>{productClass.id}</code>
											<Badge variant={DEPICTION_VARIANT[productClass.depiction]}>
												{DEPICTION_LABEL[productClass.depiction]()}
											</Badge>
										</span>
									{:else}
										{m.showcase_3d_product_browser_glyph_no_class()}
									{/each}
								</dd>
								<dt>{m.showcase_3d_product_browser_features_title()}</dt>
								<dd>
									{#each specimen.features as glyphFeature (glyphFeature.id)}
										<span class="feature" class:inherited={glyphFeature.statedBy !== specimen.id}>
											{glyphFeature.id}
											{#if glyphFeature.statedBy !== specimen.id}
												<small>{m.showcase_3d_product_browser_feature_inherited({ glyph: glyphFeature.statedBy })}</small>
											{/if}
										</span>
									{/each}
									{#each specimen.members as member (member)}
										<span class="feature inherited">
											{member} <small>{m.showcase_3d_product_browser_feature_member()}</small>
										</span>
									{/each}
								</dd>
							</dl>

							<ul class="metrics">
								<li><strong>{specimen.triangles}</strong> {m.showcase_3d_product_browser_metric_triangles()}</li>
								<li><strong>{specimen.solids}</strong> {m.showcase_3d_product_browser_metric_solids()}</li>
								<li><strong>{specimen.definitionBytes} B</strong> {m.showcase_3d_product_browser_metric_definition()}</li>
								<li><strong>{specimen.svgBytes} B</strong> {m.showcase_3d_product_browser_metric_svg()}</li>
							</ul>

							{#if specimen.diagnostics.length === 0}
								<p class="valid"><span class="i-lucide-check h-4 w-4" aria-hidden="true"></span>{m.showcase_3d_product_browser_valid()}</p>
							{:else}
								<ul class="diagnostics">
									{#each specimen.diagnostics as diagnostic (diagnostic.message)}
										<li><code>{diagnostic.code}</code> {diagnostic.message}</li>
									{/each}
								</ul>
							{/if}
						</div>
					</div>
				</Card>
			{/each}
		</div>
	</section>

	<section class="section" aria-labelledby="ladder-title">
		<h2 id="ladder-title">{m.showcase_3d_product_browser_ladder_title()}</h2>
		<p class="lede">{m.showcase_3d_product_browser_ladder_description()}</p>
		<label class="control">
			<span>{m.showcase_3d_product_browser_ladder_glyph_label()}</span>
			<Select
				bind:value={ladderGlyph}
				options={glyphs.map((glyph) => ({ value: glyph.id, label: glyph.id }))}
				aria-label={m.showcase_3d_product_browser_ladder_glyph_label()}
			/>
		</label>
		<div class="ladder" data-testid="size-ladder">
			{#each LADDER_ROWS as row (row.label)}
				<div class="ladder-row" class:grayscale={row.grayscale} data-stage={row.stage}>
					<span class="ladder-label">{row.label()}</span>
					{#each PREVIEW_SIZES as size (size)}
						<div class="ladder-cell">
							<div style:width="{size}px" style:height="{size}px">
								<GlyphSvg pose={poseOfGlyph(ladderGlyph, Number(size))} viewBox={GLYPH_VIEW_BOX} {look} />
							</div>
							<small>{size} px</small>
						</div>
					{/each}
				</div>
			{/each}
		</div>
	</section>

	<BackLink href="/showcases/3d" label={m.showcase_3d_breadcrumb()} />
</div>

<style>
	.page {
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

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

	.control.turn {
		max-width: 20rem;
	}

	/* A stage is one of two fixed backgrounds, so a glyph is judged on both whatever the page theme. */
	[data-stage='light'] {
		background: var(--glyph-stage-light);
		color: var(--glyph-stage-dark);
		--glyph-wash: var(--glyph-stage-light);
		--glyph-ground: var(--glyph-ground-day);
		--glyph-groundwater: var(--glyph-groundwater-day);
		--glyph-wall: var(--glyph-wall-day);
		--glyph-floor: var(--glyph-floor-day);
	}

	[data-stage='dark'] {
		background: var(--glyph-stage-dark);
		color: var(--glyph-stage-light);
		--glyph-wash: var(--glyph-stage-dark);
		--glyph-ground: var(--glyph-ground-night);
		--glyph-groundwater: var(--glyph-groundwater-night);
		--glyph-wall: var(--glyph-wall-night);
		--glyph-floor: var(--glyph-floor-night);
	}

	.sliders {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
		gap: var(--spacing-4);
	}

	.sliders strong {
		color: var(--color-heading);
		font-variant-numeric: tabular-nums;
	}

	.settings-link {
		color: var(--color-primary);
		font-size: var(--text-fluid-sm);
	}

	.directions {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
	}

	/* Meaning must survive without hue: the same pictures, colour removed. */
	.grayscale :global(svg),
	.grayscale :global(canvas),
	.grayscale.ladder-row :global(svg) {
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
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--spacing-2);
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	figcaption strong {
		color: var(--color-heading);
	}

	.stage-scroll {
		overflow-x: auto;
		border-radius: var(--radius-lg);
		border: 1px solid var(--color-border);
	}

	/* Wide enough that each child stays near a phone-sized glyph; a narrow screen scrolls sideways. */
	.stage {
		min-width: 36rem;
	}

	.specimens {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 26rem), 1fr));
		gap: var(--spacing-4);
	}

	.specimen-body {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-4);
		align-items: flex-start;
	}

	.preview {
		flex: none;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-border);
	}

	.facts {
		flex: 1 1 14rem;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		min-width: 0;
		font-size: var(--text-fluid-sm);
	}

	h3 {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		font-size: var(--text-fluid-base);
		color: var(--color-heading);
	}

	.intent {
		color: var(--color-body);
	}

	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--spacing-1) var(--spacing-3);
	}

	dt {
		color: var(--color-muted);
	}

	dd {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		margin: 0;
		min-width: 0;
	}

	.class {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-1);
		overflow-wrap: anywhere;
	}

	.feature {
		color: var(--color-heading);
	}

	.feature.inherited,
	.feature small {
		color: var(--color-muted);
	}

	.metrics {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		list-style: none;
		padding: 0;
		color: var(--color-muted);
	}

	.metrics strong {
		color: var(--color-heading);
		font-variant-numeric: tabular-nums;
	}

	.valid {
		display: flex;
		align-items: center;
		gap: var(--spacing-1);
		color: var(--color-success);
	}

	.diagnostics {
		color: var(--color-error);
		padding-left: var(--spacing-4);
	}

	.ladder {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		overflow-x: auto;
	}

	.ladder-row {
		display: flex;
		align-items: end;
		gap: var(--spacing-4);
		padding: var(--spacing-3);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-border);
		min-width: max-content;
	}

	.ladder-label {
		width: 6rem;
		align-self: center;
		font-size: var(--text-fluid-sm);
	}

	.ladder-cell {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-1);
	}
</style>

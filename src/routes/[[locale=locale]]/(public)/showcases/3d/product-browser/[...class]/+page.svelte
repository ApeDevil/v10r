<script lang="ts">
import { tick, untrack } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import type GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import type { GlyphCanvasStatus } from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import { GlyphSvg, webglAvailable } from '#lib/components/3d/glyphs/index.ts';
import { MotionClock } from '#lib/components/3d/glyphs/motion-clock.state.svelte.ts';
import { ProductBrowserExposure } from '#lib/components/experiences/index.ts';
import { PageHeader } from '#lib/components/index.ts';
import { Badge, Button } from '#lib/components/primitives/index.ts';
import type { GlyphDefinition } from '#lib/glyphs/glyph-definition.ts';
import type { GlyphDetail } from '#lib/glyphs/glyph-detail.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import { layoutFrame, layoutPose } from '#lib/glyphs/glyph-transition.ts';
import { layoutInMotion, MOTION_POLICY, movesUnder } from '#lib/glyphs/motion-schedule.ts';
import { GLYPH_VIEW_BOX } from '#lib/glyphs/svg-backend.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	type ClassStage,
	classStage,
	NARROW_FROM,
	type StageBox,
	type StageWidth,
	stageViewBox,
	WIDE_FROM,
} from '#lib/showcases/3d/product-browser/class-stage.ts';
import { type ClassView, classView, upFrom } from '#lib/showcases/3d/product-browser/class-view.ts';
import type { DepictionStatus, ProductClass } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { afterNavigate, goto } from '$app/navigation';
import { page } from '$app/state';

let { data } = $props();

const BASE = '/showcases/3d/product-browser';
const hrefOf = (classId: string) => localizeHref(classId === '' ? BASE : `${BASE}/${classId}`);

// ── The address is the state: a view per address, glyph definitions kept as they arrive ───────

/** Every definition received so far. A transition needs the view being left as well. */
const library = new Map<string, GlyphDefinition>();

interface Arrival {
	id: string;
	view: ClassView;
}

function arrivalOf(slice: { classId: string; classes: ProductClass[]; glyphs: GlyphDefinition[] }): Arrival {
	for (const glyph of slice.glyphs) library.set(glyph.id, glyph);
	// The load function answered 404 for an address without a view, so there is one.
	const view = classView(slice.classes, slice.classId) ?? { trail: [], shown: [], unfolded: false };
	return { id: slice.classId, view };
}

// svelte-ignore state_referenced_locally
let target = $state.raw(arrivalOf(data));
/** The view being left while a transition runs. */
let origin = $state.raw<Arrival>();
/** Position in the transition from `origin` to `target`. */
let t = $state(1);
let queued: Arrival | undefined;
let rate = 1;

const TRANSITION_MS = 560;
/** A transition overtaken by another navigation finishes this many times faster. */
const HURRY = 4;
const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)', false);
const wideScreen = new MediaQuery(`(min-width: ${WIDE_FROM}px)`, false);
const slimScreen = new MediaQuery(`(max-width: ${NARROW_FROM - 0.02}px)`, false);

let mounted = $state(false);
$effect(() => {
	mounted = true;
});

/**
 * Ambient and functional motion, on one clock for the stage. An unfold has the stage to itself:
 * whatever is moving comes to rest first, and motion starts again once the unfold has settled.
 */
const motion = new MotionClock();
/**
 * Where the reader wants to go while the glyphs in motion come to rest. Only the latest wish counts.
 * The page already answers for it: it is the class the stage names, and the one Escape leaves.
 */
let awaited = $state.raw<Arrival>();
/** Bumped when the clock was stopped for an unfold that then did not happen. */
let resumed = $state(0);

let running = false;
function run() {
	if (running) return;
	running = true;
	let last = performance.now();
	const step = (now: number) => {
		t = Math.min(1, t + ((now - last) / TRANSITION_MS) * rate);
		last = now;
		if (t >= 1) {
			origin = undefined;
			rate = 1;
			if (queued) {
				origin = target;
				target = queued;
				queued = undefined;
				t = 0;
			}
		}
		if (origin) requestAnimationFrame(step);
		else running = false;
	};
	requestAnimationFrame(step);
}

function arrive(next: Arrival) {
	if (next.id === target.id) {
		queued = undefined;
		awaited = undefined;
		rate = 1;
		return;
	}
	if (!mounted || reducedMotion.current || document.hidden) {
		motion.halt();
		resumed++;
		origin = undefined;
		queued = undefined;
		awaited = undefined;
		target = next;
		t = 1;
		return;
	}
	if (origin && next.id === origin.id) {
		// Back to where this transition started: the same motion, run the other way from here.
		[origin, target] = [target, origin];
		t = 1 - t;
		rate = 1;
		queued = undefined;
		return;
	}
	if (origin) {
		// Somewhere else mid-flight: finish this one quickly, then go. Only the latest wish counts.
		queued = next;
		rate = HURRY;
		return;
	}
	if (motion.beats.length === 0) {
		begin(next);
		return;
	}
	const waiting = awaited !== undefined;
	awaited = next;
	if (waiting) return;
	motion.rest().then(() => {
		const wished = awaited;
		awaited = undefined;
		if (wished && wished.id !== target.id && !origin) begin(wished);
		else resumed++;
	});
}

function begin(next: Arrival) {
	origin = target;
	target = next;
	t = 0;
	run();
}

$effect(() => {
	const next = arrivalOf(data);
	untrack(() => arrive(next));
});

// ── The stage: one layout per view and width, one pose per frame ─────────────────────────────

/**
 * Unknown until the browser says. Until then, and for good without JavaScript, each glyph is
 * drawn once on its own and CSS puts it where the width at hand wants it: the document carries
 * one set of pictures, not one per width.
 */
/** The stage's width as the browser lays it out, and the width it had when it was last at rest. */
let stagePixels = $state(0);
let restingPixels = $state(0);
const width = $derived<StageWidth | undefined>(
	mounted && stagePixels > 0 ? (wideScreen.current ? 'wide' : slimScreen.current ? 'slim' : 'narrow') : undefined,
);

$effect(() => {
	// A transition keeps the detail it started with: a glyph never gains or loses parts mid-flight
	// because the window was resized under it.
	if (!origin) restingPixels = stagePixels;
});
/**
 * What each glyph of the view at rest is drawn with, so that one near the threshold keeps it
 * while the window is resized (see `detailAt`). It says nothing about another view: there the
 * same class stands elsewhere at another size, and its size alone decides.
 */
const held = new Map<string, GlyphDetail>();
let heldView: ClassView | undefined;
const sized = (view: ClassView, at: StageWidth): ClassStage =>
	classStage(view, library, at, {
		pixels: restingPixels || stagePixels,
		...(view === heldView ? { held } : {}),
	});

interface Drawn {
	stage: ClassStage;
	pose: GlyphPose;
	viewBox: string;
	aspect: number;
}

const aspectOf = (stage: ClassStage) => stage.box[2] / stage.box[3];
const unplaced = $derived(
	width
		? undefined
		: {
				slim: classStage(target.view, library, 'slim'),
				narrow: classStage(target.view, library, 'narrow'),
				wide: classStage(target.view, library, 'wide'),
			},
);

const toStage = $derived(width ? sized(target.view, width) : undefined);
const fromStage = $derived(width && origin ? sized(origin.view, width) : undefined);
$effect(() => {
	// Remembered once the stage is at rest: what is on show now is what the next resize compares with.
	if (!toStage || origin) return;
	held.clear();
	for (const [key, detail] of toStage.details) held.set(key, detail);
	heldView = target.view;
});
const live = $derived.by<Drawn | undefined>(() => {
	if (!toStage) return undefined;
	if (!fromStage) {
		return {
			stage: toStage,
			pose: layoutPose(layoutInMotion(toStage.layout, motion.beats, MOTION_POLICY)),
			viewBox: stageViewBox(toStage.box),
			aspect: toStage.box[2] / toStage.box[3],
		};
	}
	// The stage grows or shrinks with its rows while the glyphs travel.
	const eased = t * t * (3 - 2 * t);
	const box = toStage.box.map(
		(value, index) => fromStage.box[index] + (value - fromStage.box[index]) * eased,
	) as ClassStage['box'];
	return {
		stage: toStage,
		pose: layoutFrame(fromStage.layout, toStage.layout, t),
		viewBox: stageViewBox(box),
		aspect: box[2] / box[3],
	};
});

const view = $derived(target.view);
const moving = $derived(origin !== undefined || awaited !== undefined);
const boxStyle = (box: StageBox | undefined) =>
	box ? `left:${box.left}%;top:${box.top}%;width:${box.width}%;height:${box.height}%` : 'display:none';
const round = (value: number) => Math.round(value * 100) / 100;
const SIDES = ['left', 'top', 'width', 'height'] as const;
/**
 * A box for each width as custom properties; the stylesheet picks the set that applies. The slim
 * set is stated only where it differs from the narrow one, which is on a stage with arrangements.
 */
const eitherStyle = (key: (stage: ClassStage) => StageBox | undefined) => {
	if (!unplaced) return 'display:none';
	const [slim, narrow, wide] = [key(unplaced.slim), key(unplaced.narrow), key(unplaced.wide)];
	if (!slim || !narrow || !wide) return 'display:none';
	return SIDES.flatMap((side) => [
		`--n-${side}:${round(narrow[side])}%`,
		`--w-${side}:${round(wide[side])}%`,
		...(round(slim[side]) === round(narrow[side]) ? [] : [`--s-${side}:${round(slim[side])}%`]),
	]).join(';');
};
type Placed = (kind: 'trail' | 'shown', id: string) => string;
const placedLive: Placed = (kind, id) => boxStyle(live?.stage[kind].get(id));
const placedEither: Placed = (kind, id) => eitherStyle((stage) => stage[kind].get(id));

/** A trail entry opens that ancestor; the last one, the class unfolded right now, collapses it. */
const trailHref = (ancestor: ProductClass, index: number) =>
	view.unfolded && index === view.trail.length - 1 ? hrefOf(upFrom(view) ?? '') : hrefOf(ancestor.id);

const DEPICTION_LABEL: Record<DepictionStatus, () => string> = {
	settled: m.showcase_3d_product_browser_depiction_settled,
	provisional: m.showcase_3d_product_browser_depiction_provisional,
	unresolved: m.showcase_3d_product_browser_depiction_unresolved,
};
const announcement = $derived(
	!view.current
		? m.showcase_3d_product_browser_announce_entry()
		: view.unfolded
			? m.showcase_3d_product_browser_announce_unfolded({ label: view.current.label, count: view.shown.length })
			: m.showcase_3d_product_browser_announce_class({ label: view.current.label }),
);

// ── Rendering preference: SVG always works, 3D is added when asked for and possible ──────────

type RenderChoice = 'auto' | '3d' | 'svg';
const RENDER_CHOICES: { value: RenderChoice; label: () => string }[] = [
	{ value: 'auto', label: m.showcase_3d_product_browser_render_auto },
	{ value: '3d', label: m.showcase_3d_product_browser_render_3d },
	{ value: 'svg', label: m.showcase_3d_product_browser_render_svg },
];
const RENDER_KEY = 'product-browser-render';
let choice = $state<RenderChoice>('auto');
let Canvas = $state<typeof GlyphCanvas>();
let canvasStatus = $state<GlyphCanvasStatus>();
let probe = $state<boolean>();

$effect(() => {
	try {
		const stored = localStorage.getItem(RENDER_KEY);
		if (stored === '3d' || stored === 'svg') choice = stored;
	} catch {
		// Storage may be blocked; the choice then lasts for this visit.
	}
});

function choose(value: RenderChoice) {
	choice = value;
	try {
		localStorage.setItem(RENDER_KEY, value);
	} catch {
		// See above.
	}
}

$effect(() => {
	if (choice === 'svg') {
		probe = undefined;
		canvasStatus = undefined;
		return;
	}
	// Auto wants a real GPU; an explicit "3D" also accepts a software renderer.
	probe = webglAvailable({ acceptSoftware: choice === '3d' });
	if (probe && !Canvas) {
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

const wants3d = $derived(choice !== 'svg' && probe === true);
const drawing3d = $derived(wants3d && canvasStatus === 'drawing');
const coarsePointer = new MediaQuery('(pointer: coarse)', false);

// ── Turning the 3D view: an optional look around, never during a transition ──────────────────

const TURN_LIMIT = 0.5;
let turn = $state(0);
let drag: { x: number; moved: boolean } | undefined;
let swallowClick = false;

function pointerdown(event: PointerEvent) {
	if (!drawing3d || moving || event.pointerType !== 'mouse' || event.button !== 0) return;
	drag = { x: event.clientX, moved: false };
}
function pointermove(event: PointerEvent) {
	if (!drag) return;
	const dx = event.clientX - drag.x;
	if (!drag.moved && Math.abs(dx) < 8) return;
	// The reader's own turn outranks the glyphs' motion.
	if (!drag.moved) motion.rest();
	drag.moved = true;
	turn = Math.max(-TURN_LIMIT, Math.min(TURN_LIMIT, dx / 260));
}
function pointerup() {
	if (!drag) return;
	swallowClick = drag.moved;
	drag = undefined;
	const settle = () => {
		turn *= 0.78;
		if (Math.abs(turn) > 0.004 && !drag) requestAnimationFrame(settle);
		else if (!drag) turn = 0;
	};
	requestAnimationFrame(settle);
}
function clickCapture(event: MouseEvent) {
	if (!swallowClick) return;
	swallowClick = false;
	event.preventDefault();
	event.stopPropagation();
}
$effect(() => {
	// A transition always runs in the fixed view: the depth layers it uses must not show.
	if (moving) turn = 0;
});

// ── Motion: on unless the reader or their system says otherwise ──────────────────────────────

const MOTION_KEY = 'product-browser-motion';
/** The reader's own choice, once made; until then their system's reduced-motion setting decides. */
let motionChosen = $state<boolean>();
const motionOn = $derived(motionChosen ?? !reducedMotion.current);

$effect(() => {
	try {
		const stored = localStorage.getItem(MOTION_KEY);
		if (stored === 'on' || stored === 'off') motionChosen = stored === 'on';
	} catch {
		// Storage may be blocked; the choice then lasts for this visit.
	}
});

function chooseMotion(on: boolean) {
	motionChosen = on;
	try {
		localStorage.setItem(MOTION_KEY, on ? 'on' : 'off');
	} catch {
		// See above.
	}
}

/**
 * The glyphs that may move: the classes on show, drawn in full, with something to show. A trail
 * glyph and a glyph drawn compact stand still: at that size motion is noise, and the detail rule
 * already keeps a glyph near the threshold from changing its mind.
 */
const movable = $derived(
	toStage && !fromStage
		? toStage.layout.items
				.filter(
					(item) =>
						toStage.shown.has(item.key) &&
						toStage.details.get(item.key) === 'full' &&
						movesUnder(item.pose, MOTION_POLICY),
				)
				.map((item) => item.key)
		: [],
);

$effect(() => {
	void resumed;
	const keys = movable;
	// Priority: an unfold, then the reader's own turn of the view, then motion.
	if (!motionOn || moving || turn !== 0 || keys.length === 0) {
		untrack(() => motion.rest());
		return;
	}
	untrack(() => motion.run(MOTION_POLICY, keys));
});
$effect(() => () => motion.halt());

/** A glyph under the pointer, or reached by keyboard, shows what it does. Touch has no hover and needs none. */
function attend(event: PointerEvent | FocusEvent, classId: string) {
	if (
		event instanceof PointerEvent ? event.pointerType !== 'mouse' : !(event.target as Element).matches(':focus-visible')
	)
		return;
	motion.attend(classId);
}

// ── Keyboard and focus ───────────────────────────────────────────────────────────────────────

let stageElement = $state<HTMLElement>();
$effect(() => (stageElement ? motion.watch(stageElement) : undefined));
const classLinks = () => [...(stageElement?.querySelectorAll<HTMLAnchorElement>('a[data-class]') ?? [])];

function keydown(event: KeyboardEvent) {
	if (event.key === 'Escape') {
		const up = upFrom((awaited ?? target).view);
		if (up === undefined) return;
		event.preventDefault();
		goto(hrefOf(up), { reset: false });
		return;
	}
	const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
	const links = classLinks();
	if (links.length === 0) return;
	const at = links.indexOf(document.activeElement as HTMLAnchorElement);
	let next: number | undefined;
	if (step !== undefined) next = at < 0 ? 0 : (at + step + links.length) % links.length;
	else if (event.key === 'Home') next = 0;
	else if (event.key === 'End') next = links.length - 1;
	if (next === undefined) return;
	event.preventDefault();
	links[next].focus();
}

let cameFrom = '';
afterNavigate(async (navigation) => {
	const left = cameFrom;
	cameFrom = data.classId;
	// The first arrival is the browser's own; focus is moved only after a navigation inside the stage.
	if (navigation.type === 'enter' || !navigation.from) return;
	await tick();
	if (!stageElement) return;
	const active = document.activeElement;
	if (active && active !== document.body && !stageElement.contains(active)) return;
	const links = classLinks();
	const back = links.find((link) => link.dataset.class === left);
	const goal = back ?? links[0] ?? stageElement.querySelector<HTMLElement>('[data-current]');
	goal?.focus({ preventScroll: true });
});
</script>

{#snippet picture(drawn: Drawn)}
	<div class="picture">
		{#if !drawing3d}
			<GlyphSvg pose={drawn.pose} viewBox={drawn.viewBox} />
		{/if}
		{#if wants3d && Canvas}
			<div class="canvas">
				<Canvas
					pose={drawn.pose}
					viewBox={drawn.viewBox}
					{turn}
					label={announcement}
					maxPixelRatio={coarsePointer.current ? 1.5 : 2}
					onstatus={(status) => (canvasStatus = status)}
				/>
			</div>
		{/if}
	</div>
{/snippet}

{#snippet controls(placed: Placed)}
	{#if view.trail.length > 0}
		<nav aria-label={m.showcase_3d_product_browser_trail_label()}>
			<ol class="trail">
				{#each view.trail as ancestor, index (ancestor.id)}
					{@const collapses = view.unfolded && index === view.trail.length - 1}
					<li style={placed('trail', ancestor.id)}>
						<a
							href={trailHref(ancestor, index)}
							aria-current={collapses ? 'true' : undefined}
							aria-label={collapses ? m.showcase_3d_product_browser_collapse({ label: ancestor.label }) : undefined}
							data-trail={ancestor.id}
						>
							<span>{ancestor.label}</span>
						</a>
					</li>
				{/each}
			</ol>
		</nav>
	{/if}
	<ul class="classes" aria-label={m.showcase_3d_product_browser_classes_label()}>
		{#each view.shown as shown (shown.id)}
			<li style={placed('shown', shown.id)}>
				{#if view.unfolded || !view.current}
					<a
						href={hrefOf(shown.id)}
						data-class={shown.id}
						onpointerenter={(event) => attend(event, shown.id)}
						onpointerleave={() => motion.attend(undefined)}
						onfocus={(event) => attend(event, shown.id)}
						onblur={() => motion.attend(undefined)}
					>
						<span>{shown.label}</span>
					</a>
				{:else}
					<span class="current" aria-current="page" data-current tabindex="-1"><span>{shown.label}</span></span>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<svelte:head>
	<meta name="description" content={data.publication.description} />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={data.publication.heading ?? m.showcase_3d_product_browser_title()} />
	<meta property="og:description" content={data.publication.description} />
	<meta property="og:image" content={`${page.url.origin}${data.publication.stagePicture}`} />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:alt" content={data.publication.stagePictureAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<link rel="alternate" type="text/markdown" href={data.publication.markdown} />
</svelte:head>

<ProductBrowserExposure classId={data.classId} />

<div class="page">
	<PageHeader
		title={m.showcase_3d_product_browser_title()}
		description={m.showcase_3d_product_browser_description()}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_breadcrumb(), href: '/showcases/3d' },
			{ label: m.showcase_3d_product_browser_breadcrumb() },
		]}
	/>

	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="stage"
		class:moving
		bind:this={stageElement}
		bind:clientWidth={stagePixels}
		data-testid="product-stage"
		data-class={(awaited ?? target).id}
		data-backend={drawing3d ? 'webgl' : 'svg'}
		data-moving={moving ? 'true' : 'false'}
		data-motion={motionOn ? 'on' : 'off'}
		data-beats={motion.beats.map((beat) => beat.key).join(' ')}
		data-sveltekit-reset="false"
		onkeydown={keydown}
		onpointerdown={pointerdown}
		onpointermove={pointermove}
		onpointerup={pointerup}
		onpointerleave={pointerup}
		onclickcapture={clickCapture}
	>
		{#if live}
			<div class="frame" style:aspect-ratio={live.aspect}>
				{@render picture(live)}
				{@render controls(placedLive)}
			</div>
		{:else if unplaced}
			<div
				class="frame either"
				style:--s-aspect={round(aspectOf(unplaced.slim))}
				style:--n-aspect={round(aspectOf(unplaced.narrow))}
				style:--w-aspect={round(aspectOf(unplaced.wide))}
			>
				{#each unplaced.wide.layout.items as item (item.key)}
					<div class="glyph" style={eitherStyle((stage) => stage.glyphs.get(item.key))}>
						<GlyphSvg pose={item.pose} viewBox={GLYPH_VIEW_BOX} />
					</div>
				{/each}
				{@render controls(placedEither)}
			</div>
		{/if}
	</div>

	<p class="sr-only" aria-live="polite" data-testid="announcement">{announcement}</p>

	<div class="caption">
		{#if data.publication.heading}
			<h2 class="class-name" data-testid="class-name">{data.publication.heading}</h2>
		{/if}
		{#if view.current}
			<p data-testid="intent">{library.get(view.current.glyph)?.intent}</p>
			{#if view.current.depiction !== 'settled'}
				<p class="depiction">
					<Badge variant={view.current.depiction === 'unresolved' ? 'error' : 'warning'}>
						{m.showcase_3d_product_browser_depiction_note({ status: DEPICTION_LABEL[view.current.depiction]() })}
					</Badge>
					{view.current.note}
				</p>
			{/if}
		{/if}
		<p class="publication" data-testid="publication">
			<a href={data.publication.stagePicture} data-sveltekit-reload>{m.showcase_3d_product_browser_picture_link()}</a>
			<span aria-hidden="true">·</span>
			<a href={data.publication.markdown} data-sveltekit-reload>{m.showcase_3d_product_browser_text_link()}</a>
		</p>
	</div>

	<footer class="foot">
		<div class="render" role="group" aria-label={m.showcase_3d_product_browser_render_label()}>
			<span>{m.showcase_3d_product_browser_render_label()}</span>
			{#each RENDER_CHOICES as option (option.value)}
				<Button
					variant={choice === option.value ? 'secondary' : 'ghost'}
					size="sm"
					aria-pressed={choice === option.value}
					data-render={option.value}
					onclick={() => choose(option.value)}
				>
					{option.label()}
				</Button>
			{/each}
		</div>
		<div class="render" role="group" aria-label={m.showcase_3d_product_browser_motion_toggle()}>
			<span>{m.showcase_3d_product_browser_motion_toggle()}</span>
			{#each [true, false] as on (on)}
				<Button
					variant={motionOn === on ? 'secondary' : 'ghost'}
					size="sm"
					aria-pressed={motionOn === on}
					data-motion-choice={on ? 'on' : 'off'}
					onclick={() => chooseMotion(on)}
				>
					{on ? m.showcase_3d_product_browser_motion_toggle_on() : m.showcase_3d_product_browser_motion_toggle_off()}
				</Button>
			{/each}
		</div>
		{#if choice === '3d' && probe === false}
			<p class="unavailable" data-testid="render-unavailable">{m.showcase_3d_product_browser_render_unavailable()}</p>
		{/if}
		<p class="note">
			{m.showcase_3d_product_browser_note_illustrative()}
			<a href={localizeHref(`${BASE}/glyphs`)}>{m.showcase_3d_product_browser_lab_link()}</a>
		</p>
		<p class="note keys">{m.showcase_3d_product_browser_keys_hint()}</p>
	</footer>
</div>

<style>
	.page {
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
	}

	/* No card, no border: the glyphs are the interface. */
	.stage {
		width: 100%;
		max-width: 68rem;
		margin: 0 auto;
	}

	.frame {
		position: relative;
		width: 100%;
	}

	/* Before the script knows the width: every box carries both placements, the width picks one. */
	.either {
		aspect-ratio: var(--n-aspect);
	}

	.glyph {
		position: absolute;
		container-type: inline-size;
	}

	/* Without a script nothing knows a glyph's size but the stylesheet: it leaves the detail out
	   below the same 72 px the script uses (COMPACT_BELOW, `#lib/glyphs/glyph-detail.ts`). */
	@container (width < 72px) {
		.glyph :global(path[data-detail]) {
			display: none;
		}
	}

	.either .glyph,
	.either li {
		left: var(--n-left);
		top: var(--n-top);
		width: var(--n-width);
		height: var(--n-height);
	}

	@media (max-width: 299.98px) {
		.either {
			aspect-ratio: var(--s-aspect);
		}

		.either .glyph,
		.either li {
			left: var(--s-left, var(--n-left));
			top: var(--s-top, var(--n-top));
			width: var(--s-width, var(--n-width));
			height: var(--s-height, var(--n-height));
		}

		/* Three ancestors leave some 45 px beside each glyph: a smaller name breaks once, not twice. */
		.trail a {
			font-size: var(--text-fluid-xs);
		}
	}

	@media (min-width: 720px) {
		.either {
			aspect-ratio: var(--w-aspect);
		}

		.either .glyph,
		.either li {
			left: var(--w-left);
			top: var(--w-top);
			width: var(--w-width);
			height: var(--w-height);
		}
	}

	.picture,
	.canvas {
		position: absolute;
		inset: 0;
	}

	ol,
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	li {
		position: absolute;
	}

	li > a,
	li > .current {
		display: flex;
		width: 100%;
		height: 100%;
		border-radius: var(--radius-lg);
		color: var(--color-fg);
		text-decoration: none;
		font-size: var(--text-fluid-sm);
		line-height: 1.25;
		-webkit-tap-highlight-color: transparent;
		transition: opacity var(--duration-fast) var(--ease-default);
	}

	/* A class: its name under its glyph. */
	.classes a,
	.classes .current {
		align-items: flex-end;
		justify-content: center;
		text-align: center;
		padding: var(--spacing-2);
		font-weight: 600;
	}

	.classes .current {
		font-size: var(--text-fluid-base);
		color: var(--color-heading);
	}

	/* An ancestor: its name beside its small glyph. */
	.trail a {
		align-items: center;
		padding-left: 52%;
		color: var(--color-muted);
	}

	.trail a[aria-current] {
		color: var(--color-heading);
		font-weight: 600;
	}

	li > a:hover span {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	li > a:focus-visible,
	li > .current:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	/* Names wait for their glyphs to arrive. */
	.moving li > a,
	.moving li > .current {
		opacity: 0;
	}

	.class-name {
		margin: 0;
		font-size: var(--text-fluid-lg);
		color: var(--color-heading);
	}

	.publication {
		display: flex;
		justify-content: center;
		gap: var(--spacing-2);
		font-size: var(--text-fluid-sm);
	}

	.publication a {
		color: var(--color-primary);
	}

	.caption {
		min-height: 3.5rem;
		max-width: 60ch;
		margin: 0 auto;
		text-align: center;
		color: var(--color-muted);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.depiction {
		font-size: var(--text-fluid-sm);
	}

	.foot {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-2);
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
		text-align: center;
	}

	.render {
		display: flex;
		align-items: center;
		gap: var(--spacing-1);
	}

	.render span {
		margin-right: var(--spacing-2);
	}

	.note a {
		margin-left: var(--spacing-2);
		color: var(--color-primary);
	}

	/* Keys are of no use where there is no keyboard. */
	@media (pointer: coarse) {
		.keys {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		li > a,
		li > .current {
			transition: none;
		}
	}
</style>

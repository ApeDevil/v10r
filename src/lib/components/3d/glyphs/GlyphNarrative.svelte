<script lang="ts" module>
import type { GlyphDefinition } from '#lib/glyphs/glyph-definition.ts';

/** The words around the picture, resolved for one locale before the component is drawn. */
export interface GlyphNarrativeCopy {
	title: string;
	lede: string;
	skip: string;
	chapters: string;
	/** `{number}`, `{count}`, `{title}` and `{picture}` are filled in for the chapter on screen. */
	stage: string;
	rendering: string;
	auto: string;
	svg: string;
	webgl: string;
	unavailable: string;
	lost: string;
	stills: string;
	moving: string;
	note: string;
}

/** One chapter's words: its heading, its text, and what its picture shows for a reader who cannot see it. */
export interface GlyphNarrativeChapter {
	id: string;
	title: string;
	body: string;
	picture: string;
}

/** Everything the narrative is drawn from: plain data, so the server can hand it to the browser as it is. */
export interface GlyphNarrativeProps {
	glyphs: readonly GlyphDefinition[];
	/** The stations in order, by glyph; one chapter per station that is not an interlude. */
	path: readonly { glyph: string; interlude?: true }[];
	chapters: readonly GlyphNarrativeChapter[];
	copy: GlyphNarrativeCopy;
	/** One picture box for every station, so the picture never zooms between chapters. */
	viewBox: string;
	/** The id of what follows the narrative: where "skip" goes. */
	after: string;
}
</script>

<script lang="ts">
// A spatial narrative: one canonical model (a glyph family and a path through it), one state
// (narrative progress, read from the scroll position), one pose per frame, drawn by the SVG
// backend, or by the WebGL backend where a probe says it can run.
//
// The server renders this component to HTML (`svelte/server`), so every chapter, every still
// picture and the first frame are in the document before any script runs. The browser hydrates it
// only when a reader reaches a page that has one, and only then does anything listen to the scroll.
// Its styles are `glyph-narrative.css`, which the server writes beside the HTML: the browser
// never downloads them as script, and a page without a narrative never downloads them at all.
import { MediaQuery } from 'svelte/reactivity';
import type GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import type { GlyphCanvasStatus } from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import { ToggleGroup } from '#lib/components/primitives/index.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { chapterAt, narrativePose, narrativeProgress } from '#lib/glyphs/glyph-narrative.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { GlyphSvg, webglAvailable } from '#lib/components/3d/glyphs/index.ts';

let { glyphs, path, chapters, copy, viewBox, after }: GlyphNarrativeProps = $props();

/** Every station posed once: the rest poses the picture moves between. */
const stations = $derived.by(() => {
	const library = glyphLibrary(glyphs);
	return path.map((station) => ({ pose: poseOf(library, station.glyph), interlude: station.interlude }));
});
const rests = $derived(stations.filter((station) => !station.interlude).map((station) => station.pose));

/** The state: how far through the chapters the reader is, 0 to chapters − 1. */
let progress = $state(0);
const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)', false);
/** With reduced motion the picture shows only chapters, never the moves between them. */
const shown = $derived(reducedMotion.current ? chapterAt(progress, chapters.length) : progress);
const frame = $derived(narrativePose(stations, shown));
const current = $derived(chapterAt(progress, chapters.length));

const fill = (template: string, values: Record<string, string | number>) =>
	template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
const label = $derived(
	fill(copy.stage, {
		number: current + 1,
		count: chapters.length,
		title: chapters[current]?.title ?? '',
		picture: chapters[current]?.picture ?? '',
	}),
);

/** Set once the component runs in a browser: the controls only work there. */
let enhanced = $state(false);
/** The reader asked for the chapters' own still pictures instead of one moving one. */
let stills = $state(false);

let root = $state<HTMLElement>();
let stage = $state<HTMLElement>();
/** Whether the narrative is on screen, or close to it: nothing is read or drawn otherwise. */
let near = $state(false);

$effect(() => {
	enhanced = true;
	if (!root) return;
	const element = root;
	const observer = new IntersectionObserver(([entry]) => (near = entry.isIntersecting), { rootMargin: '50% 0px' });
	observer.observe(element);
	return () => observer.disconnect();
});

// ── Scroll → progress: read once per frame while the narrative is near and moving ───────────────

const besideQuery = new MediaQuery('(min-width: 60rem)', true);

$effect(() => {
	if (!near || stills || !root) return;
	const element = root;
	const beside = besideQuery.current;
	let pending = 0;
	const read = () => {
		pending = 0;
		const items = element.querySelectorAll<HTMLElement>('[data-narrative-chapter]');
		const anchors = [...items].map((item) => {
			const box = item.getBoundingClientRect();
			return box.top + box.height / 2;
		});
		// Beside the text the reading line is the middle of the window; under a picture pinned to
		// the top of a narrow screen, it is a little above the middle of what is left below it.
		const top = beside ? 0 : (stage?.getBoundingClientRect().bottom ?? 0);
		const line = top + (window.innerHeight - top) * (beside ? 0.5 : 0.4);
		// Thousandths: a finer step changes no pixel, and an unchanged value draws nothing.
		progress = Math.round(narrativeProgress(anchors, line) * 1000) / 1000;
	};
	const request = () => {
		if (!pending) pending = requestAnimationFrame(read);
	};
	read();
	window.addEventListener('scroll', request, { passive: true });
	window.addEventListener('resize', request, { passive: true });
	return () => {
		window.removeEventListener('scroll', request);
		window.removeEventListener('resize', request);
		if (pending) cancelAnimationFrame(pending);
	};
});

// ── WebGL: probed, then loaded; the SVG is drawn whenever the canvas is not ─────────────────────

let rendering = $state<'auto' | 'svg' | '3d'>('auto');
let Canvas = $state<typeof GlyphCanvas>();
let canvasStatus = $state<GlyphCanvasStatus>();
let probe = $state<boolean>();

$effect(() => {
	if (!enhanced || rendering === 'svg') {
		probe = undefined;
		return;
	}
	// Auto asks for hardware; choosing 3D accepts a software rasteriser, as the product browser does.
	probe = webglAvailable({ acceptSoftware: rendering === '3d' });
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
/** One context at most, and only while the narrative is near: leaving releases it. */
const wants3d = $derived(rendering !== 'svg' && probe === true && near && !stills);
const drawing3d = $derived(wants3d && canvasStatus === 'drawing');
const backend = $derived(drawing3d ? 'webgl' : 'svg');
const notice = $derived(
	rendering === '3d' && probe === false
		? copy.unavailable
		: rendering !== 'svg' && canvasStatus === 'context-lost'
			? copy.lost
			: '',
);
</script>

<section
	bind:this={root}
	class="glyph-narrative"
	class:stills
	aria-labelledby="narrative-title"
	data-glyph-narrative
	data-progress={progress}
	data-chapter={chapters[current]?.id}
	data-backend={backend}
>
	<header class="intro">
		<h2 id="narrative-title">{copy.title}</h2>
		<p>{copy.lede}</p>
		<p class="skip"><a href={`#${after}`}>{copy.skip}</a></p>
	</header>

	<div class="controls" data-narrative-controls>
		{#if enhanced}
			{#if !stills}
				<span class="control">
					<span>{copy.rendering}</span>
					<ToggleGroup
						bind:value={() => rendering, (value) => (rendering = value === 'svg' || value === '3d' ? value : 'auto')}
						size="sm"
						items={[
							{ value: 'auto', label: copy.auto },
							{ value: 'svg', label: copy.svg },
							{ value: '3d', label: copy.webgl },
						]}
					/>
				</span>
			{/if}
			<ToggleGroup
				bind:value={() => (stills ? 'stills' : 'moving'), (value) => (stills = value === 'stills')}
				size="sm"
				items={[
					{ value: 'moving', label: copy.moving },
					{ value: 'stills', label: copy.stills },
				]}
			/>
			{#if notice}<span class="notice" role="status">{notice}</span>{/if}
		{/if}
	</div>

	<nav class="chapter-nav" aria-label={copy.chapters}>
		<ol>
			{#each chapters as chapter, index (chapter.id)}
				<li>
					<a href={`#narrative-${chapter.id}`} aria-current={!stills && index === current ? 'step' : undefined}>
						<span class="number">{index + 1}</span>
						{chapter.title}
					</a>
				</li>
			{/each}
		</ol>
	</nav>

	<div class="body">
		<div class="stage" bind:this={stage} data-narrative-stage>
			<div class="picture">
				{#if !drawing3d}
					<GlyphSvg pose={frame} {viewBox} {label} />
				{/if}
				{#if Canvas && wants3d}
					<div class="canvas" class:hidden={!drawing3d}>
						<Canvas pose={frame} {viewBox} {label} onstatus={(status) => (canvasStatus = status)} />
					</div>
				{/if}
			</div>
		</div>

		<ol class="chapters">
			{#each chapters as chapter, index (chapter.id)}
				<li id={`narrative-${chapter.id}`} class="chapter" class:current={index === current} data-narrative-chapter>
					<h3><span class="number">{index + 1}</span> {chapter.title}</h3>
					<p>{chapter.body}</p>
					<figure class="still" data-narrative-still>
						<GlyphSvg pose={rests[index]} {viewBox} label={chapter.picture} />
					</figure>
				</li>
			{/each}
		</ol>
	</div>

	<p class="note">{copy.note}</p>
</section>

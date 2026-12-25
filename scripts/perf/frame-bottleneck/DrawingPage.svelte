<script lang="ts">
import { flushSync } from 'svelte';
import GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import GlyphSvg from '#lib/components/3d/glyphs/GlyphSvg.svelte';
import { svgPaths } from '#lib/glyphs/svg-backend.ts';
import { NARROW_FROM, WIDE_FROM } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { CanvasDrawing } from './canvas-drawing.ts';
import type { DrawingName } from './drawing-page.ts';
import { ElementDrawing } from './element-drawing.ts';
import { FRAME_MARK } from './frame-trace.ts';
import { type Picture, unfoldPictures } from './unfold-pictures.ts';

const query = new URLSearchParams(location.search);
const drawing = (query.get('drawing') ?? 'svg') as DrawingName;
if (query.has('dark')) document.documentElement.classList.add('dark');

const pixels = document.documentElement.clientWidth;
const pictureAt = unfoldPictures(pixels >= WIDE_FROM ? 'wide' : pixels >= NARROW_FROM ? 'narrow' : 'slim', pixels);

const ONE_PIXEL = { width: 1 / devicePixelRatio, height: 1 / devicePixelRatio };

let picture = $state.raw<Picture>(pictureAt(0));
let canvas = $state<HTMLCanvasElement>();
let svg = $state<SVGSVGElement>();

const onCanvas = $derived(canvas && new CanvasDrawing(canvas));
const onElements = $derived(svg && new ElementDrawing(svg));

const DRAW: Record<DrawingName, (next: Picture) => void> = {
	svg: () => {},
	webgl: () => {},
	'no-drawing': ({ pose }) => svgPaths(pose),
	'svg-by-hand': ({ pose, viewBox }) => onElements?.draw(pose, viewBox),
	'canvas-2d-path-data': (next) => onCanvas?.drawPathData(next.pose, next.viewBox, sizeOf(next)),
	'canvas-2d': (next) => onCanvas?.drawFaces(next.pose, next.viewBox, sizeOf(next)),
	'canvas-2d-one-pixel': (next) => onCanvas?.drawFaces(next.pose, next.viewBox, ONE_PIXEL),
};
const sizeOf = ({ aspect }: Picture) => ({ width: pixels, height: pixels / aspect });

function show(t: number) {
	const next = pictureAt(t);
	flushSync(() => (picture = next));
	DRAW[drawing](next);
}

const nextFrame = () => new Promise<number>(requestAnimationFrame);

window.drawingPage = {
	show,
	async unfold(pictures, times) {
		for (let time = 0; time < times; time++)
			for (const way of [1, -1])
				for (let index = 1; index <= pictures; index++) {
					await nextFrame();
					performance.mark(FRAME_MARK.moving);
					show(way === 1 ? index / pictures : 1 - index / pictures);
				}
	},
};
</script>

<div class="frame" style:aspect-ratio={picture.aspect}>
	{#if drawing === 'svg'}
		<GlyphSvg pose={picture.pose} viewBox={picture.viewBox} />
	{:else if drawing === 'webgl'}
		<GlyphCanvas pose={picture.pose} viewBox={picture.viewBox} label="Unfold" maxPixelRatio={1.5} />
	{:else if drawing.startsWith('canvas-2d')}
		<canvas bind:this={canvas}></canvas>
	{:else if drawing === 'svg-by-hand'}
		<svg bind:this={svg} aria-hidden="true"></svg>
	{/if}
</div>

<style>
	.frame {
		width: 100%;
		position: relative;
	}
	canvas,
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>

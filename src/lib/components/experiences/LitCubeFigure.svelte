<script lang="ts">
/**
 * E5's picture: a lit cube on WebGL where the browser or host gives a context, and the identical
 * SVG where it does not (or `?rendering=svg` asks for it). The faces are computed once on the CPU
 * (`cubeFaces`); WebGL only rasterises them, so both paths show the same picture and the
 * fallback is not a lesser one. The path taken is shown and reported, never guessed.
 *
 * Server rendering draws the SVG; the browser then probes WebGL and swaps the canvas in only
 * when it has drawn a frame. Nothing asks the GPU who it is.
 */
import { onMount } from 'svelte';
import { cubeTokenFill } from '#lib/experiences/experience-pictures.ts';
import { CUBE_VIEW_BOX, cubeFaces } from '#lib/experiences/lit-cube-geometry.ts';
import type { CubeRenderer, RenderingProbe } from '#lib/experiences/lit-cube-webgl.ts';

interface Props {
	yaw: number;
	pitch: number;
	light: number;
	tone: string;
	label: string;
	/** Skip WebGL (the `?rendering=svg` switch), so the fallback can be seen where WebGL works. */
	forceSvg?: boolean;
	/** Called once the rendering path is known. */
	onprobe?: (probe: RenderingProbe) => void;
}

let { yaw, pitch, light, tone, label, forceSvg = false, onprobe }: Props = $props();

const faces = $derived(cubeFaces(yaw, pitch, light));
const fill = $derived(cubeTokenFill(tone));

let canvas: HTMLCanvasElement | undefined = $state();
let renderer: CubeRenderer | undefined = $state();
let drawn = $state(false);
let probe: RenderingProbe | undefined = $state();
let colorOf: ((face: (typeof faces)[number]) => [number, number, number]) | undefined;

onMount(() => {
	let disposed = false;
	import('#lib/experiences/lit-cube-webgl.ts').then(({ cubeRenderer, cssColorRgb }) => {
		if (disposed || !canvas) return;
		const size = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1)) || 480;
		canvas.width = size;
		canvas.height = size;
		renderer = cubeRenderer(canvas, forceSvg);
		const style = getComputedStyle(canvas);
		colorOf = (face) => {
			const css = fill(face).replace(/var\((--[\w-]+)\)/g, (_, name: string) => style.getPropertyValue(name).trim());
			return cssColorRgb(css);
		};
		probe = renderer.probe;
		onprobe?.(renderer.probe);
	});
	return () => {
		disposed = true;
		renderer?.dispose();
	};
});

$effect(() => {
	if (!renderer || renderer.probe.path === 'svg' || !colorOf) return;
	const paint = colorOf;
	drawn = renderer.draw(faces, paint);
});

const path = $derived(probe?.path ?? 'svg');
const webgl = $derived(path !== 'svg' && drawn);
</script>

<figure class="lit-cube" data-testid="lit-cube" data-rendering={webgl ? path : 'svg'} data-probed={probe ? 'true' : 'false'}>
	<canvas bind:this={canvas} class:hidden={!webgl} role="img" aria-label={label}></canvas>
	{#if !webgl}
		<svg viewBox={CUBE_VIEW_BOX} role="img" aria-label={label}>
			{#each faces as face (face.name)}
				<polygon points={face.points.map(([x, y]) => `${x},${y}`).join(' ')} style:fill={fill(face)} />
			{/each}
		</svg>
	{/if}
</figure>

<style>
	.lit-cube {
		position: relative;
		width: min(100%, 22rem);
		aspect-ratio: 1;
		margin: 0;
		border-radius: var(--radius-md);
		background: var(--color-subtle);
	}

	canvas,
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}

	.hidden {
		position: absolute;
		inset: 0;
		visibility: hidden;
	}
</style>

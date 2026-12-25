<script lang="ts">
import { onMount } from 'svelte';
import GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import GlyphSvg from '#lib/components/3d/glyphs/GlyphSvg.svelte';
import { type Arm, drawnBy, type SceneName, sceneOf, type ViewName } from './scenes.ts';

const query = new URLSearchParams(location.search);
const scene = sceneOf(query.get('scene') as SceneName, query.get('view') as ViewName);
const arm = query.get('arm') as Arm;
const backend = query.get('backend');

let t = $state(0);
let draw = $state.raw(drawnBy(arm, scene));
const pose = $derived(draw(scene.poseAt(t)));
const viewBox = $derived(scene.viewBoxAt(t));
const box = $derived(viewBox.split(' ').map(Number));

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
const afterRendering = new MessageChannel();
const rendered = () =>
	new Promise<void>((resolve) => {
		afterRendering.port1.onmessage = () => resolve();
		afterRendering.port2.postMessage(null);
	});

/** One pass over these moments, one per frame; main-thread milliseconds of each, painting's part included. */
async function play(moments: readonly number[]): Promise<number[]> {
	const busy: number[] = [];
	for (const moment of moments) {
		await nextFrame();
		const started = performance.now();
		t = moment;
		await rendered();
		busy.push(performance.now() - started);
	}
	return busy;
}

onMount(() => {
	const forward = Array.from({ length: scene.frames }, (_, index) => (index + 1) / scene.frames);
	window.geometryPage = {
		show: async (moment) => {
			draw = drawnBy(arm, scene);
			t = moment;
			await nextFrame();
			await nextFrame();
		},
		motion: async () => {
			draw = drawnBy(arm, scene);
			const busy = await play(forward);
			draw = drawnBy(arm, scene);
			return [...busy, ...(await play([...forward.toReversed().slice(1), 0]))];
		},
		swaps: (times) => play(Array.from({ length: times }, (_, index) => scene.rests[(index + 1) % scene.rests.length])),
	};
});
</script>

<div style:width="{scene.width}px" style:aspect-ratio={box[2] / box[3]} data-picture>
	{#if backend === 'webgl'}
		<GlyphCanvas {pose} {viewBox} label="Fixture" />
	{:else}
		<GlyphSvg {pose} {viewBox} label="Fixture" />
	{/if}
</div>

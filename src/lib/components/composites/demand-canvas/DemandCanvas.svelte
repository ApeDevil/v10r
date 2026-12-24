<script lang="ts">
import { Canvas } from '@threlte/core';
import { WebGLRenderer } from 'three';
import { type FrameLoopSleep, sleepWhenStill } from '#lib/showcases/3d/static-scene/frame-loop-sleep.ts';
import type { DemandCanvasProps } from './demand-canvas.ts';
import FrameLoopWake from './FrameLoopWake.svelte';
import { releaseOnDispose } from './release-canvas.ts';

let { children, ...canvas }: DemandCanvasProps = $props();

const made: { frameLoop?: FrameLoopSleep } = {};

function createRenderer(element: HTMLCanvasElement) {
	const renderer = new WebGLRenderer({
		canvas: element,
		powerPreference: 'high-performance',
		antialias: true,
		alpha: true,
	});
	made.frameLoop = sleepWhenStill(renderer);
	return releaseOnDispose(renderer);
}
</script>

<Canvas {...canvas} {createRenderer}>
	<FrameLoopWake {made} />
	{@render children?.()}
</Canvas>

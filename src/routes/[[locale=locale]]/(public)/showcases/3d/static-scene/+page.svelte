<script lang="ts">
import { Canvas, T } from '@threlte/core';
import { GLTF, OrbitControls } from '@threlte/extras';
import { WebGLRenderer } from 'three';
import { BoundaryFallback } from '#lib/components/composites/index.ts';
import { BackLink, PageHeader, ShowcaseDocs } from '#lib/components/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { type FrameLoopSleep, sleepWhenStill } from '#lib/showcases/3d/static-scene/frame-loop-sleep.ts';
import { THRELTE_MAKE_DEFAULT } from '#lib/utils/threlte-workarounds.ts';

let frameLoop = $state<FrameLoopSleep>();
let container = $state<HTMLElement>();

function createRenderer(canvas: HTMLCanvasElement) {
	const renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: true, alpha: true });
	frameLoop = sleepWhenStill(renderer);
	return renderer;
}

$effect(() => {
	const element = container;
	if (!element || !frameLoop) return;
	const wake = frameLoop.wake;
	const inputs = ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const;
	for (const input of inputs) element.addEventListener(input, wake, { passive: true });
	const observer = new ResizeObserver(wake);
	observer.observe(element);
	return () => {
		for (const input of inputs) element.removeEventListener(input, wake);
		observer.disconnect();
	};
});
</script>
<div class="page">
	<PageHeader
		title={m.showcase_3d_static_title()}
		description={m.showcase_3d_static_description()}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_breadcrumb(), href: '/showcases/3d' },
			{ label: m.showcase_3d_static_breadcrumb() }
		]}
	>
		<ShowcaseDocs />
	</PageHeader>
</div>

<svelte:boundary>
	<div class="container" bind:this={container}>
		<Canvas {createRenderer}>
			<T.PerspectiveCamera makeDefault={THRELTE_MAKE_DEFAULT} position={[3, 3, 3]}>
				<OrbitControls />
			</T.PerspectiveCamera>
			<T.DirectionalLight position={[10, 10, 10]} intensity={1} />
			<T.AmbientLight intensity={0.5} />

			<GLTF url="/models/DamagedHelmet.glb" onload={() => frameLoop?.wake()} />
		</Canvas>
	</div>

	{#snippet failed(error, reset)}
		<BoundaryFallback
			title="3D scene unavailable"
			description="WebGL is required. Check browser support or graphics drivers."
			minHeight="100vh"
			{reset}
		/>
	{/snippet}
</svelte:boundary>

<div class="page">
	<BackLink href="/showcases/3d" label={m.showcase_3d_breadcrumb()} />
</div>

<style>
	.page {
		max-width: var(--layout-narrow-width);
		margin: 0 auto;
		padding: var(--spacing-7) var(--spacing-4);
	}

	.container {
		width: 100%;
		height: 100vh;
	}
</style>

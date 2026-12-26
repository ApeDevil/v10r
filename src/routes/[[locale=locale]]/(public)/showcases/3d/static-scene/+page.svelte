<script lang="ts">
import { T } from '@threlte/core';
import { GLTF, OrbitControls } from '@threlte/extras';
import DemandCanvas from '#lib/components/composites/demand-canvas/DemandCanvas.svelte';
import { BoundaryFallback } from '#lib/components/composites/index.ts';
import { BackLink, ShowcaseHead } from '#lib/components/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { THRELTE_MAKE_DEFAULT } from '#lib/utils/threlte-workarounds.ts';
</script>
<div class="page">
	<ShowcaseHead />
</div>

<svelte:boundary>
	<div class="container">
		<DemandCanvas>
			<T.PerspectiveCamera makeDefault={THRELTE_MAKE_DEFAULT} position={[3, 3, 3]}>
				<OrbitControls />
			</T.PerspectiveCamera>
			<T.DirectionalLight position={[10, 10, 10]} intensity={1} />
			<T.AmbientLight intensity={0.5} />

			<GLTF url="/models/DamagedHelmet.glb" />
		</DemandCanvas>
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

<script lang="ts">
import DemandCanvas from '#lib/components/composites/demand-canvas/DemandCanvas.svelte';
import { BoundaryFallback } from '#lib/components/composites/index.ts';
import { BackLink, PageHeader, ShowcaseDocs, ToggleGroup } from '#lib/components/index.ts';
import * as m from '#lib/paraglide/messages.js';
import Scene from './_components/Scene.svelte';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let currentAnimation = $state(reducedMotion ? '' : 'Survey');
const animationNames = ['Survey', 'Walk', 'Run'];
</script>
<div class="page">
	<PageHeader
		title={m.showcase_3d_animated_title()}
		description={m.showcase_3d_animated_description()}
		breadcrumbs={[
			{ label: m.nav_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_breadcrumb(), href: '/showcases/3d' },
			{ label: m.showcase_3d_animated_breadcrumb() }
		]}
	>
		<ShowcaseDocs />
	</PageHeader>
</div>

<div class="controls">
	<ToggleGroup
		items={animationNames.map((anim) => ({ value: anim }))}
		bind:value={() => currentAnimation, (v) => { if (v) currentAnimation = v; }}
	/>
</div>

<svelte:boundary>
	<div class="container">
		<DemandCanvas>
			<Scene {currentAnimation} />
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
	.controls {
		position: absolute;
		top: var(--spacing-4);
		left: var(--spacing-4);
		z-index: 5;
		display: flex;
		gap: var(--spacing-2);
	}
	.controls :global(.toggle-group) {
		gap: var(--spacing-2);
	}
	.controls :global(.toggle-group .toggle-group-item) {
		height: auto;
		padding: var(--spacing-2) var(--spacing-4);
		background: var(--color-subtle);
		color: var(--color-fg);
		border: none;
		border-radius: var(--radius-sm);
		font-weight: 400;
		cursor: pointer;
	}
	.controls :global(.toggle-group .toggle-group-item[data-state='on']) {
		background: var(--color-primary);
		color: var(--color-bg);
	}
</style>

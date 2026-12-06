<script lang="ts">
import { MODELS, MODELS_BY_ID } from '#lib/3d/models.ts';
import { SceneCard, ViewerDialog } from '#lib/components/3d/index.ts';
import { BackLink, NavGrid, PageHeader, ShowcaseDocs } from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { goto } from '$app/navigation';
import { page } from '$app/state';

let { data } = $props();

/** The section's words, resolved in the build for this locale (`spatial-copy.ts`). */
const copy = $derived(data.spatial);

const activeModel = $derived(page.state.modelId ? MODELS_BY_ID.get(page.state.modelId) : undefined);

let viewerOpen = $derived(!!page.state.viewerOpen);

// The Adaptive Spatial Rendering demonstration is imported once its section is in view: the
// glyph kernel and its pictures are no cost to a visitor who only opens a model.
let demoSection = $state<HTMLElement>();
let Demo = $state<typeof import('./_components/ParcelRouteDemo.svelte').default>();

$effect(() => {
	if (!demoSection || Demo) return;
	const observer = new IntersectionObserver((entries) => {
		if (!entries.some((entry) => entry.isIntersecting)) return;
		observer.disconnect();
		void import('./_components/ParcelRouteDemo.svelte').then((module) => {
			Demo = module.default;
		});
	});
	observer.observe(demoSection);
	return () => observer.disconnect();
});

function openViewer(modelId: string) {
	// Shallow: the URL names the model (a shareable link to /showcases/3d/[model]) while the
	// viewer opens over this page instead of loading that one.
	void goto(localizeHref(`/showcases/3d/${modelId}`), { shallow: true, state: { viewerOpen: true, modelId } });
}

function closeViewer() {
	history.back();
}
</script>
<PageContainer width="default" class="pt-7">
	<PageHeader
		title={m.showcase_3d_title()}
		description={m.showcase_3d_description()}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_title() }
		]}
	>
		<ShowcaseDocs />
	</PageHeader>

	<NavGrid>
		{#each MODELS as model (model.id)}
			<SceneCard
				{model}
				paused={viewerOpen}
				onclick={() => openViewer(model.id)}
			/>
		{/each}
	</NavGrid>

	<h2 class="pages-heading">{m.showcase_3d_pages_heading()}</h2>
	<NavGrid>
		<LinkCard
			href="/docs/blueprint/3d/adaptive-spatial-rendering"
			icon="i-lucide-layers"
			title={copy.cardTitle}
			description={copy.cardDescription}
		/>
		<LinkCard
			href="/showcases/3d/product-browser"
			icon="i-lucide-network"
			title={m.showcase_3d_product_browser_title()}
			description={m.showcase_3d_card_product_browser_desc()}
		/>
		<LinkCard
			href="/showcases/3d/compose"
			icon="i-lucide-plug"
			title={m.showcase_3d_compose_title()}
			description={m.showcase_3d_compose_description()}
		/>
		<LinkCard
			href="/showcases/3d/mcp"
			icon="i-lucide-box"
			title={m.showcase_3d_tab_mcp()}
			description={m.showcase_3d_card_mcp_desc()}
		/>
		<LinkCard
			href="/showcases/experiences"
			icon="i-lucide-share-2"
			title={m.showcase_3d_card_experiences_title()}
			description={m.showcase_3d_card_experiences_desc()}
		/>
	</NavGrid>

	<section class="spatial" aria-labelledby="spatial-heading" bind:this={demoSection}>
		<h2 id="spatial-heading" class="pages-heading">{copy.heading}</h2>
		<p class="lede">{copy.lede}</p>
		{#if Demo}
			<Demo {copy} />
		{:else}
			<p class="lede">{copy.loading}</p>
		{/if}
	</section>

	<BackLink href="/showcases" label={m.showcase_breadcrumb_showcases()} />
</PageContainer>

{#if activeModel}
	<ViewerDialog
		model={activeModel}
		open={viewerOpen}
		onclose={closeViewer}
	/>
{/if}

<style>
	.pages-heading {
		font-size: var(--text-fluid-lg);
		font-weight: 600;
		margin: var(--spacing-7) 0 var(--spacing-4);
	}

	.spatial {
		margin-bottom: var(--spacing-7);
	}

	.lede {
		color: var(--color-muted);
		max-width: 70ch;
		margin-bottom: var(--spacing-4);
	}
</style>

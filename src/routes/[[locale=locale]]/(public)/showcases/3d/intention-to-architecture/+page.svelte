<script lang="ts">
import GlyphNarrative from '#lib/components/3d/glyphs/GlyphNarrative.svelte';
import '#lib/components/3d/glyphs/glyph-narrative.css';
// Each component from its own module, not the barrels: the page's preload list stays its own.
import BackLink from '#lib/components/composites/back-link/BackLink.svelte';
import PageHeader from '#lib/components/composites/page-header/PageHeader.svelte';
import ShowcaseDocs from '#lib/components/composites/showcase-docs/ShowcaseDocs.svelte';
import PageContainer from '#lib/components/layout/PageContainer.svelte';
import * as m from '#lib/paraglide/messages.js';

let { data } = $props();

const narrative = $derived(data.narrative);

/**
 * Without scripts nothing is pinned or moving: each chapter shows its own still picture and the
 * controls, which need a script, are not shown.
 */
const WITHOUT_SCRIPTS =
	'<style>[data-narrative-stage],[data-narrative-controls]{display:none!important}' +
	'[data-narrative-still]{display:block!important}[data-narrative-chapter]{min-height:0!important}</style>';
</script>

<svelte:head>
	<noscript>{@html WITHOUT_SCRIPTS}</noscript>
</svelte:head>

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={narrative.copy.title}
		description={narrative.copy.lede}
		breadcrumbs={[
			{ label: m.showcase_breadcrumb_home(), href: '/' },
			{ label: m.showcase_breadcrumb_showcases(), href: '/showcases' },
			{ label: m.showcase_3d_title(), href: '/showcases/3d' },
			{ label: narrative.copy.title }
		]}
	>
		<ShowcaseDocs />
	</PageHeader>

	<GlyphNarrative {...narrative} />

	<div id={narrative.after}>
		<BackLink href="/showcases/3d" label={m.showcase_3d_title()} />
	</div>
</PageContainer>

<script lang="ts">
import GlyphNarrative from '#lib/components/3d/glyphs/GlyphNarrative.svelte';
import '#lib/components/3d/glyphs/glyph-narrative.css';
// Each component from its own module, not the barrels: the page's preload list stays its own.
import BackLink from '#lib/components/composites/back-link/BackLink.svelte';
import ShowcaseHead from '#lib/components/composites/showcase-head/ShowcaseHead.svelte';
import PageContainer from '#lib/components/layout/PageContainer.svelte';
import * as m from '#lib/paraglide/messages.js';

let { data } = $props();

const narrative = $derived(data.narrative);

const WITHOUT_SCRIPTS =
	'<style>[data-narrative-stage],[data-narrative-controls]{display:none!important}' +
	'[data-narrative-still]{display:block!important}[data-narrative-chapter]{min-height:0!important}</style>';
</script>

<svelte:head>
	<noscript>{@html WITHOUT_SCRIPTS}</noscript>
</svelte:head>

<PageContainer width="wide" class="pt-7">
	<ShowcaseHead />

	<GlyphNarrative {...narrative} />

	<div id={narrative.after}>
		<BackLink href="/showcases/3d" label={m.showcase_3d_title()} />
	</div>
</PageContainer>

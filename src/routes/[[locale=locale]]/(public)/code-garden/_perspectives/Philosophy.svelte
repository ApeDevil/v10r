<script lang="ts">
/**
 * Philosophy: the garden in the doctrine's own words, the three disciplines it stands beside, and the
 * five facets that say what a healthy codebase looks like. Drawn in the build (`+page.server.ts`).
 */
import type { GardenView } from './view.ts';

let { view }: { view: GardenView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
</script>

<section aria-labelledby="garden-heading" class="lead">
	<h2 id="garden-heading">{copy.garden}</h2>
	{#each doctrine.prose.garden as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
	<p class="muted">
		{copy.englishNote}
		{#if view.hrefs.doctrine}<a href={view.hrefs.doctrine}>{copy.openDoctrine}</a>{/if}
	</p>
</section>

<section aria-labelledby="disciplines-heading">
	<h2 id="disciplines-heading">{copy.disciplinesHeading}</h2>
	<ul class="triad">
		<li>
			<a href={view.hrefs.ontology}><span class="i-lucide-layers" aria-hidden="true"></span> {copy.ontology}</a>
			<p>{copy.disciplineOntology}</p>
		</li>
		<li data-here>
			<strong><span class="i-lucide-sprout" aria-hidden="true"></span> {copy.garden}</strong>
			<span class="tag">{copy.here}</span>
			<p>{copy.disciplineGarden}</p>
		</li>
		<li>
			<a href={view.hrefs.ced}><span class="i-lucide-coins" aria-hidden="true"></span> {copy.ced}</a>
			<p>{copy.disciplineCed}</p>
		</li>
	</ul>
</section>

<section aria-labelledby="facets-heading">
	<h2 id="facets-heading">{copy.facetsHeading}</h2>
	<blockquote class="quote" lang="en">{doctrine.credo}</blockquote>
	<ol class="beds" lang="en">
		{#each doctrine.facets as facet (facet.facet)}
			<li>
				<strong>{facet.facet}</strong>
				<p>{facet.meaning}</p>
			</li>
		{/each}
	</ol>
</section>

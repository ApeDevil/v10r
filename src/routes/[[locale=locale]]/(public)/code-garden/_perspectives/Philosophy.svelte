<script lang="ts">
/**
 * Philosophy: the garden in the doctrine's own words, the three disciplines it stands beside, and the
 * five facets that say what a healthy codebase looks like. Drawn in the build (`+page.server.ts`).
 */
import { ReadAloud } from '#lib/components/composites/read-aloud/index.ts';
import type { GardenView } from './view.ts';

let { view }: { view: GardenView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
</script>

<section id="garden-lead" aria-labelledby="garden-heading" class="lead">
	<ReadAloud target={['garden-lead']} labels={view.readAloud(copy.garden)}>
		<h2 id="garden-heading">{copy.garden}</h2>
	</ReadAloud>
	{#each doctrine.prose.garden as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
	<p class="muted" data-read-aloud-skip>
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

<section id="garden-facets" aria-labelledby="facets-heading">
	<ReadAloud target={['garden-facets']} labels={view.readAloud(copy.facetsHeading)}>
		<h2 id="facets-heading">{copy.facetsHeading}</h2>
	</ReadAloud>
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

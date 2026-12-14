<script lang="ts">
import VModel from './VModel.svelte';
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
</script>

<VModel {view} />

<section aria-labelledby="terms-heading">
	<h2 id="terms-heading">{copy.termsHeading}</h2>
	<ul class="terms" lang="en">
		{#each doctrine.terms as row (row.term)}
			<li>
				<strong class="term">{row.term}</strong>
				<p class="ask">{row.question}</p>
				<dl>
					<dt>{copy.answeredBy}</dt>
					<dd>{row.answeredBy}</dd>
					<dt>{copy.doesNotShow}</dt>
					<dd>{row.doesNotShow}</dd>
				</dl>
			</li>
		{/each}
	</ul>
	<p class="muted" data-read-aloud-skip>
		{copy.englishNote}
		{#if view.hrefs.doctrine}<a href={view.hrefs.doctrine}>{copy.openDoctrine}</a>{/if}
	</p>
</section>

<section aria-labelledby="limits-heading">
	<h2 id="limits-heading">{copy.limitsHeading}</h2>
	{#each doctrine.limits as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

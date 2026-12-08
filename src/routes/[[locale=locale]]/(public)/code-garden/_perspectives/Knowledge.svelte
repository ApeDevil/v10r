<script lang="ts">
/**
 * Knowledge: the four kinds of knowledge and where each usually lives, with its exception, then the
 * questions to ask before an edit. Drawn in the build (`+page.server.ts`).
 */
import type { GardenView } from './view.ts';

let { view }: { view: GardenView } = $props();
const copy = $derived(view.copy);
const doctrine = $derived(view.doctrine);
</script>

<section aria-labelledby="knowledge-heading">
	<h2 id="knowledge-heading">{copy.knowledgeHeading}</h2>
	{#each doctrine.prose.knowledge as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
	<ol class="kinds" lang="en">
		{#each doctrine.knowledge as kind (kind.kind)}
			<li>
				<strong>{kind.kind}</strong>
				<p>{kind.carries}</p>
				<span class="cell-label">{copy.livesIn}</span>
				<p>{kind.livesIn}</p>
				<span class="cell-label">{copy.exception}</span>
				<p class="muted">{kind.exception}</p>
			</li>
		{/each}
	</ol>
</section>

<section aria-labelledby="checks-heading">
	<h2 id="checks-heading">{copy.checksHeading}</h2>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr><th scope="col">{copy.adding}</th><th scope="col">{copy.ask}</th><th scope="col">{copy.owner}</th></tr>
			</thead>
			<tbody>
				{#each doctrine.checks as check (check.adding)}
					<tr><th scope="row">{check.adding}</th><td>{check.ask}</td><td>{check.owner}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

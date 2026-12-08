<script lang="ts">
/**
 * Expression: the same intention written twice, comment-dependent and then domain-expressive and
 * enforced, with what, how, why and expected kept apart; then the doctrine's anti-patterns. Each
 * example says whether it is illustrative or quoted from this repository.
 */
import type { GardenView } from './view.ts';

let { view }: { view: GardenView } = $props();
const copy = $derived(view.copy);
</script>

<section>
	<p class="muted">{copy.expressionIntro}</p>
	{#each view.examples as example (example.id)}
		<article class="example" aria-labelledby="example-{example.id}">
			<h3 id="example-{example.id}" lang="en">{example.title}</h3>
			<span class="tag" data-kind={example.provenance}>
				{example.provenance === 'repository' ? copy.tagRepository : copy.tagIllustrative}
			</span>
			<div class="pair">
				<figure data-side="before">
					<figcaption>{copy.before}</figcaption>
					<pre lang="en"><code>{example.before}</code></pre>
				</figure>
				<figure data-side="after">
					<figcaption>{copy.after}</figcaption>
					<pre lang="en"><code>{example.after}</code></pre>
				</figure>
			</div>
			<dl class="facets" lang="en">
				<div><dt>{copy.what}</dt><dd>{example.what}</dd></div>
				<div><dt>{copy.how}</dt><dd>{example.how}</dd></div>
				<div><dt>{copy.why}</dt><dd>{example.why}</dd></div>
				<div><dt>{copy.expected}</dt><dd>{example.expected}</dd></div>
			</dl>
		</article>
	{/each}
</section>

<section aria-labelledby="anti-patterns-heading">
	<h2 id="anti-patterns-heading">{copy.antiPatternsHeading}</h2>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr>
					<th scope="col">{copy.antiPatternsHeading}</th>
					<th scope="col">{copy.why}</th>
					<th scope="col">{copy.instead}</th>
				</tr>
			</thead>
			<tbody>
				{#each view.doctrine.antiPatterns as row (row.antiPattern)}
					<tr><th scope="row">{row.antiPattern}</th><td>{row.why}</td><td>{row.instead}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

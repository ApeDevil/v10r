<script lang="ts">
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const example = $derived(view.doctrine.invariant);
</script>

<section aria-labelledby="invariant-heading">
	<h2 id="invariant-heading">{copy.invariantHeading}</h2>
	{#each example.prose as paragraph, index (paragraph)}
		<p lang="en">{paragraph}</p>
		{#if index === 1}
			<figure class="plate" data-read-aloud-skip>
				<figcaption class="cell-label">{copy.invariantPlate}</figcaption>
				<pre><code>for every path p without a locale prefix, every locale l:
  read(write(p, l)) = p

examples:  write("/ced", de) = "/de/ced"    read("/de/ced") = "/ced"</code></pre>
			</figure>
		{/if}
	{/each}
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr>
					<th scope="col">{copy.evidence}</th>
					<th scope="col">{copy.says}</th>
					<th scope="col">{copy.leavesOpen}</th>
				</tr>
			</thead>
			<tbody>
				{#each example.evidence as row (row.evidence)}
					<tr><th scope="row">{row.evidence}</th><td>{row.says}</td><td>{row.leavesOpen}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#each example.verdict as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

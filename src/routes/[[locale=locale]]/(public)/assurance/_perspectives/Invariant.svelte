<script lang="ts">
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const example = $derived(view.doctrine.invariant);

const MODE = {
	examples: 'isExamples',
	generated: 'isGenerated',
	exhaustive: 'isExhaustive',
	proof: 'isProof',
} as const;
</script>

<section aria-labelledby="invariant-heading">
	<h2 id="invariant-heading">{copy.invariantHeading}</h2>
	<p lang="en">{example.prose[0]}</p>
	<figure class="plate" data-read-aloud-skip>
		<figcaption class="cell-label">{copy.invariantPlate}</figcaption>
		<pre><code>for every path p without a locale prefix, every locale l:
  read(write(p, l)) = p

examples:  write("/cost-efficiency", de) = "/de/cost-efficiency"    read("/de/cost-efficiency") = "/cost-efficiency"</code></pre>
	</figure>
	<p lang="en">{example.prose[2]}</p>
</section>

<section id="input-space" aria-labelledby="input-heading">
	<h2 id="input-heading" data-narration="always">{copy.isHeading}</h2>
	<figure class="figure">
		<div class="space-figure" data-read-aloud-skip>
			<ol class="spaces">
				{#each view.figures.inputSpace as entry (entry.mode)}
					<li data-mode={entry.mode}>
						<p class="cell-label">
							{copy[MODE[entry.mode]]}
							{#if entry.sufficient}<span class="tag" data-kind="sufficient">{copy.isSufficient}</span>{/if}
						</p>
						<div class="space" aria-hidden="true"></div>
						<p lang="en"><span class="cell-label">{copy.says}</span>{entry.row.says}</p>
						<p lang="en"><span class="cell-label">{copy.leavesOpen}</span>{entry.row.leavesOpen}</p>
					</li>
				{/each}
			</ol>
			<p class="space-legend">
				<span data-mark="domain">{copy.isLegendDomain}</span>
				<span data-mark="model">{copy.isLegendModel}</span>
				<span data-mark="code">{copy.isLegendCode}</span>
			</p>
		</div>
		<figcaption>{copy.isCaption} <span class="illustrative">{copy.isIllustrative}</span></figcaption>
	</figure>
	{#each example.verdict as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
	{#if view.hrefs.doctrine}
		<p class="muted" data-read-aloud-skip>
			<a href="{view.hrefs.doctrine}#finite-tests-and-a-universal-invariant">{copy.openDoctrine}</a>
		</p>
	{/if}
</section>

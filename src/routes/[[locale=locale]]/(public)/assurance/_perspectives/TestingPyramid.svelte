<script lang="ts">
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const KINDS = ['verification', 'validation', 'both'] as const;
</script>

<section id="pyramid" aria-labelledby="pyramid-heading">
	<h2 id="pyramid-heading" data-narration="always">{copy.pyHeading}</h2>
	<figure class="figure">
		<div class="strategy" data-read-aloud-skip>
			<div class="pyramid-frame">
				<p class="axis" aria-hidden="true"><span>{copy.pyFew}</span><span>{copy.pyMany}</span></p>
				<ol class="pyramid" lang="en">
					{#each view.figures.pyramid as band (band.band)}
						<li data-band={band.band}>
							{#each band.evidence as entry (entry.evidence)}<span class="tag" data-kind={entry.question}
									>{entry.evidence}</span
								>{/each}
						</li>
					{/each}
				</ol>
			</div>
			<div class="beside">
				<div>
					<p class="cell-label">{copy.pyGates}</p>
					<p class="chips" lang="en">
						{#each view.figures.alwaysOn as entry (entry.evidence)}<span class="tag" data-kind={entry.question}
								>{entry.evidence}</span
							>{/each}
					</p>
				</div>
				<div>
					<p class="cell-label">{copy.pyOther}</p>
					<ul>
						<li><a href="#ladder-heading">{copy.pyReview}</a></li>
						<li><a href="#formal">{copy.pyProof}</a></li>
					</ul>
				</div>
			</div>
			<p class="muted"><span class="illustrative">{copy.pyRelative}</span> <span class="kinds">{#each KINDS as kind (kind)}<span class="tag" data-kind={kind}>{copy[kind]}</span>{/each}</span></p>
		</div>
		<figcaption>{copy.pyCaption}</figcaption>
	</figure>

	{#if view.hrefs.doctrine}
		<p id="evidence-heading"><a href="{view.hrefs.doctrine}#evidence-in-velociraptor">{copy.pyDetails}</a></p>
	{/if}
</section>

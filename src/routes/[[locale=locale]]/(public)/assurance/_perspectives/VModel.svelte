<script lang="ts">
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);

const LEVEL = { needs: 'vmNeeds', requirements: 'vmRequirements', design: 'vmDesign', detail: 'vmDetail' } as const;
const CHECK = { acceptance: 'vmAcceptance', system: 'vmSystem', integration: 'vmIntegration', unit: 'vmUnit' } as const;
const RELATION = { validates: 'vmValidates', verifies: 'vmVerifies' } as const;
const KINDS = ['verification', 'validation', 'both'] as const;
</script>

<section id="v-model" aria-labelledby="what-heading">
	<h2 id="what-heading" data-narration="always">{copy.vmHeading}</h2>
	<figure class="figure">
		<div class="vmodel" data-read-aloud-skip>
			<p class="v-arms" aria-hidden="true"><span>{copy.vmDefine} ↘</span><span>↗ {copy.vmCheck}</span></p>
			<ol>
				{#each view.figures.vModel as row, depth (row.level)}
					<li style="--depth: {depth}" data-relation={row.relation}>
						<strong class="v-define">{copy[LEVEL[row.level]]}</strong>
						<span class="v-link">{copy[RELATION[row.relation]]}</span>
						<span class="v-check">
							<strong>{copy[CHECK[row.check]]}</strong>
							<span class="chips" lang="en">
								{#each row.evidence as entry (entry.evidence)}<span class="tag" data-kind={entry.question}
										>{entry.evidence}</span
									>{/each}
							</span>
						</span>
					</li>
				{/each}
				<li class="v-base" style="--depth: {view.figures.vModel.length}"><strong>{copy.vmCode}</strong></li>
			</ol>
			<p class="v-iterate"><span aria-hidden="true">↻</span> {copy.vmIterate}</p>
			<p class="muted"><span class="kinds">{#each KINDS as kind (kind)}<span class="tag" data-kind={kind}>{copy[kind]}</span>{/each}</span></p>
		</div>
		<figcaption>{copy.vmCaption}</figcaption>
	</figure>
</section>

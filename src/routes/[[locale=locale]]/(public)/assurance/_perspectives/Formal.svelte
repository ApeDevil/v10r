<script lang="ts">
import type { NumberedStep, ProofNode } from './teaching-figures.ts';
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const formal = $derived(view.doctrine.formal);
const map = $derived(view.figures.proofMap);
const at = (node: ProofNode) => map.nodes.find((entry) => entry.node === node);
const ZONES = [
	{ zone: 'model', label: 'pmModelZone', nodes: ['specification', 'model', 'proof'] },
	{ zone: 'code', label: 'pmCodeZone', nodes: ['validation'] },
] as const;
</script>

{#snippet step(entry: NumberedStep)}
	<span class="cell-label">{entry.number}</span>
	<strong lang="en">{entry.lead}</strong>
	<span lang="en">{entry.detail}</span>
{/snippet}

{#snippet node(name: ProofNode)}
	{@const entry = at(name)}
	{#if entry}
		<div class="pm-node" data-node={name}>
			{@render step(entry.step)}
			{#if entry.goesWrong}<p class="pm-fails"><span class="cell-label">{copy.goesWrong}</span><span lang="en">{entry.goesWrong}</span></p>{/if}
		</div>
	{/if}
{/snippet}

<section aria-labelledby="formal-heading">
	<h2 id="formal-heading">{copy.formalHeading}</h2>
	<figure class="figure" id="proof-map">
		<div class="proofmap" data-read-aloud-skip>
			<p class="pm-end">{@render step(map.choose)}</p>
			{#each ZONES as zone, index (zone.zone)}
				{#if index === 1}
					<div class="pm-link">
						<span class="pm-arrow" aria-hidden="true">⇣ ?</span>
						{@render node('linkage')}
					</div>
				{/if}
				<div class="pm-zone" data-zone={zone.zone}>
					<p class="cell-label">{copy[zone.label]}</p>
					<ol class="pm-chain">
						{#each zone.nodes as name (name)}<li>{@render node(name)}</li>{/each}
					</ol>
				</div>
			{/each}
			<div class="pm-base">{@render node('trusted')}</div>
			<p class="pm-end">{@render step(map.report)}</p>
		</div>
	</figure>
	{#each formal.intro as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
	{#if view.hrefs.formal}
		<p class="muted" data-read-aloud-skip><a href={view.hrefs.formal}>{copy.openDoctrine}</a></p>
	{/if}
</section>

<div class="fit">
	<section aria-labelledby="earns-heading">
		<h2 id="earns-heading">{copy.earnsHeading}</h2>
		<ul lang="en">
			{#each formal.earns as item (item)}<li>{item}</li>{/each}
		</ul>
	</section>
	<section aria-labelledby="not-heading">
		<h2 id="not-heading">{copy.notHeading}</h2>
		<ul lang="en">
			{#each formal.not as item (item)}<li>{item}</li>{/each}
		</ul>
	</section>
</div>

<section aria-labelledby="alternatives-heading">
	<h2 id="alternatives-heading">{copy.alternativesHeading}</h2>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr><th scope="col">{copy.approach}</th><th scope="col">{copy.preferWhen}</th></tr>
			</thead>
			<tbody>
				{#each formal.alternatives as row (row.approach)}
					<tr><th scope="row">{row.approach}</th><td>{row.preferWhen}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section aria-labelledby="lean-heading">
	<h2 id="lean-heading">{copy.leanHeading}</h2>
	{#each formal.lean as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

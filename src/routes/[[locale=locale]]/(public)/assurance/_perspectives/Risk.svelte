<script lang="ts">
import Criticality from './Criticality.svelte';
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const risk = $derived(view.doctrine.risk);
</script>

<section aria-labelledby="risk-heading">
	<h2 id="risk-heading">{copy.riskHeading}</h2>
	<blockquote class="quote" lang="en">{risk.credo}</blockquote>
	{#each risk.prose as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

<section aria-labelledby="factors-heading">
	<h2 id="factors-heading">{copy.factorsHeading}</h2>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr>
					<th scope="col">{copy.factor}</th>
					<th scope="col">{copy.question}</th>
					<th scope="col">{copy.raisesWhen}</th>
				</tr>
			</thead>
			<tbody>
				{#each risk.factors as row (row.factor)}
					<tr><th scope="row">{row.factor}</th><td>{row.question}</td><td>{row.raisesWhen}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>

<section aria-labelledby="examples-heading">
	<h2 id="examples-heading">{copy.examplesHeading}</h2>
	<ul class="changes" lang="en">
		{#each risk.examples as row, index (row.change)}
			<li data-level={index === 0 ? 'low' : 'high'}>
				<strong>{row.change}</strong>
				<dl>
					<dt>{copy.reading}</dt>
					<dd>{row.reading}</dd>
					<dt>{copy.sufficient}</dt>
					<dd>{row.sufficient}</dd>
				</dl>
			</li>
		{/each}
	</ul>
</section>

<section aria-labelledby="ladder-heading">
	<h2 id="ladder-heading">{copy.ladderHeading}</h2>
	<ol class="ladder" lang="en">
		{#each risk.ladder as row (row.rung)}
			<li>
				<strong>{row.rung}</strong>
				<p>{row.adds}</p>
				<p class="muted"><span class="cell-label">{copy.earnsWhen}</span> {row.earnsWhen}</p>
			</li>
		{/each}
	</ol>
</section>

<section aria-labelledby="guide-heading">
	<h2 id="guide-heading">{copy.guideHeading}</h2>
	<ol class="guide" lang="en">
		{#each risk.guide as step (step.lead)}
			<li><strong>{step.lead}</strong> {step.detail}</li>
		{/each}
	</ol>
</section>

<section aria-labelledby="residual-heading">
	<h2 id="residual-heading">{copy.residualHeading}</h2>
	{#each risk.residual as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

<section aria-labelledby="bypass-heading">
	<h2 id="bypass-heading">{copy.bypassHeading}</h2>
	{#each risk.bypass as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

<Criticality {view} />

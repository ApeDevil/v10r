<script lang="ts">
import type { AssuranceView } from './view.ts';

let { view }: { view: AssuranceView } = $props();
const copy = $derived(view.copy);
const formal = $derived(view.doctrine.formal);
</script>

<section aria-labelledby="formal-heading">
	<h2 id="formal-heading">{copy.formalHeading}</h2>
	{#each formal.intro as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
	{#if view.hrefs.formal}
		<p class="muted" data-read-aloud-skip><a href={view.hrefs.formal}>{copy.openDoctrine}</a></p>
	{/if}
</section>

<section aria-labelledby="parts-heading">
	<h2 id="parts-heading">{copy.partsHeading}</h2>
	<div class="scroll">
		<table lang="en">
			<thead>
				<tr>
					<th scope="col">{copy.part}</th>
					<th scope="col">{copy.partIs}</th>
					<th scope="col">{copy.goesWrong}</th>
				</tr>
			</thead>
			<tbody>
				{#each formal.parts as row (row.part)}
					<tr><th scope="row">{row.part}</th><td>{row.is}</td><td>{row.goesWrong}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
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

<section aria-labelledby="steps-heading">
	<h2 id="steps-heading">{copy.stepsHeading}</h2>
	<ol class="guide" lang="en">
		{#each formal.steps as step (step.lead)}
			<li><strong>{step.lead}</strong> {step.detail}</li>
		{/each}
	</ol>
</section>

<section aria-labelledby="lean-heading">
	<h2 id="lean-heading">{copy.leanHeading}</h2>
	{#each formal.lean as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

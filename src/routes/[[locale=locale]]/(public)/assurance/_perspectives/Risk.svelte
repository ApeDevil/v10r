<script lang="ts">
import BowTie from './BowTie.svelte';
import Criticality from './Criticality.svelte';
import RiskProportion from './RiskProportion.svelte';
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

<RiskProportion {view} />

<section aria-labelledby="bypass-heading">
	<h2 id="bypass-heading">{copy.bypassHeading}</h2>
	{#each risk.bypass as paragraph (paragraph)}
		<p lang="en">{paragraph}</p>
	{/each}
</section>

<BowTie {view} />

<section aria-labelledby="guide-heading">
	<h2 id="guide-heading" data-narration="always">{copy.guideHeading}</h2>
	<ol class="guide" lang="en">
		{#each risk.guide as step (step.lead)}
			<li><strong>{step.lead}</strong></li>
		{/each}
	</ol>
</section>

<section aria-labelledby="residual-heading">
	<h2 id="residual-heading" data-narration="always">{copy.residualHeading}</h2>
	<p lang="en">{risk.residual[0]}</p>
	{#if view.hrefs.doctrine}
		<p class="muted" data-read-aloud-skip><a href="{view.hrefs.doctrine}#decision-guide">{copy.openDoctrine}</a></p>
	{/if}
</section>

<Criticality {view} />

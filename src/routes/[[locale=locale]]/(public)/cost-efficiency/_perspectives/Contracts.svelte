<script lang="ts">
/**
 * Contracts: the canonical contract table as lanes, in the order a request meets them (declared →
 * where → held true by); the limits this repository declares, read from the code; and what lies
 * outside the application or is only illustrated.
 */
import Adaptation from './Adaptation.svelte';
import Allocation from './Allocation.svelte';
import type { CedView } from './view.ts';

let { view }: { view: CedView } = $props();
const words = $derived(view.copy.perspectives);
const limits = $derived(view.copy.limits);
const page = $derived(view.copy.page);
</script>

<p class="muted lead">{words.ctrIntro}</p>
<div class="plate control">
	<p class="tag" data-kind="enforced">{words.enforced}</p>
	<p class="contract-row contract-head" aria-hidden="true">
		<span>{words.declared}</span><span>{words.where}</span><span>{words.held}</span>
	</p>
	{#each view.lanes as lane (lane.kind)}
		<section class="lane" aria-label={lane.name}>
			<h3>{lane.name}</h3>
			<ol lang="en">
				{#each lane.contracts as contract (contract.where)}
					<li class="contract-row">
						<span><span class="cell-label">{words.declared}</span>{contract.declared}</span>
						<span><span class="cell-label">{words.where}</span><code>{contract.where}</code></span>
						<span><span class="cell-label">{words.held}</span>{contract.heldBy}</span>
					</li>
				{/each}
			</ol>
		</section>
	{/each}
	<div class="beyond">
		<p><span class="tag" data-kind="outside">{words.outside}</span> {words.outsideBody}</p>
		<p><span class="tag" data-kind="illustrated">{words.illustrated}</span> {words.illustratedBody}</p>
	</div>
</div>

<section id="limits" aria-labelledby="limits-heading">
	<h2 id="limits-heading">{view.titles.limits}</h2>
	<p class="muted">{limits.intro}</p>
	<div class="scroll">
		<table class="bars">
			<thead>
				<tr>
					<th scope="col">{limits.limit}</th>
					<th scope="col">{limits.value}</th>
					<th scope="col">{limits.counted}</th>
					<th scope="col">{limits.where}</th>
				</tr>
			</thead>
			<tbody>
				{#each view.limits as limit (limit.where)}
					<tr>
						<th scope="row">{limit.name}</th>
						<td class="num">{limit.value}</td>
						<td><span class="tag" data-kind={limit.counted === limits.shared ? 'shared' : 'instance'}>{limit.counted}</span></td>
						<td><code>{limit.where}</code></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<p class="muted">{limits.degrade} {limits.cap}</p>
</section>

<section id="safety" aria-labelledby="safety-heading">
	<h2 id="safety-heading">{view.titles.safety}</h2>
	<p>{page.safetyBody}</p>
	<p class="muted">
		{page.safetyNoGuarantee}
		{#if view.hrefs.safety}<a href={view.hrefs.safety}>{page.safetyLink}</a>{/if}
	</p>
</section>

<Allocation {view} />

<Adaptation {view} />

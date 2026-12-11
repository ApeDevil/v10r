<script lang="ts">
/**
 * Economics: the month priced by the Cost-Efficient Design engine at the dated list price, what the
 * list cannot price counted beside it, and the standing parts the profile runs, as counts.
 */
import type { ScaleEvaluation } from '#lib/scalability/scale-evaluation.ts';
import { figure, money } from '../figures.ts';
import type { ScaleCopy } from '../page-copy.ts';

let {
	evaluation,
	copy,
	locale,
	currency,
	pricesChecked,
}: { evaluation: ScaleEvaluation; copy: ScaleCopy; locale: string; currency: string; pricesChecked: string } = $props();

const month = $derived(evaluation.economics.month);
const complexity = $derived(evaluation.economics.complexity);
const priced = $derived(month.lines.filter((line) => line.amount > 0));
const counted = $derived(month.counted.filter((line) => line.amount > 0));
</script>

<p>{copy.economicsLead}</p>
<p class="headline">
	{copy.economicsTotal}
	<strong>{month.total === null ? copy.kinds.unknown : money(month.total, locale, currency)}</strong>
	<span class="tag" data-kind={evaluation.economics.kind}>{copy.kinds[evaluation.economics.kind]}</span>
	{#if month.coverage === 'partial'}<span class="tag" data-kind="floor">{copy.economicsFloor}</span>{/if}
</p>
<p class="muted">{copy.economicsBefore.replace('{date}', pricesChecked)}</p>

<div class="pair">
	<div class="scroll">
		<table>
			<caption>{copy.economicsPriced}</caption>
			<thead>
				<tr><th scope="col">{copy.unit}</th><th scope="col">{copy.amount}</th><th scope="col">{copy.cost}</th></tr>
			</thead>
			<tbody>
				{#each priced as line (line.unit)}
					<tr>
						<th scope="row">{copy.units[line.unit] ?? line.unit}</th>
						<td>{figure(line.amount, locale)}</td>
						<td>{line.cost === null ? '—' : money(line.cost, locale, currency)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<div class="scroll">
		<table>
			<caption>{copy.economicsCounted}</caption>
			<thead>
				<tr><th scope="col">{copy.unit}</th><th scope="col">{copy.amount}</th></tr>
			</thead>
			<tbody>
				{#each counted as line (line.unit)}
					<tr>
						<th scope="row">{copy.units[line.unit] ?? line.unit}</th>
						<td>{figure(line.amount, locale)}</td>
					</tr>
				{:else}
					<tr><td colspan="2">{copy.economicsNothingCounted}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<h3>{copy.complexityHeading}</h3>
<ul class="counts">
	<li><strong>{complexity.standingUnits}</strong> {copy.complexityStanding}</li>
	<li><strong>{complexity.regions}</strong> {copy.complexityRegions}</li>
	<li><strong>{complexity.deploymentUnits}</strong> {copy.complexityDeployments}</li>
	<li><strong>{complexity.managedDependencies}</strong> {copy.complexityDependencies}</li>
	<li><strong>{complexity.synchronousNetworkConnections}</strong> {copy.complexitySynchronous}</li>
	<li><strong>{complexity.trustBoundaryCrossings}</strong> {copy.complexityBoundaries}</li>
	<li><strong>{complexity.hypotheticalComponents}</strong> {copy.complexityHypothetical}</li>
</ul>
<p class="muted">{copy.complexityNote}</p>

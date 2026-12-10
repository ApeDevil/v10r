<script lang="ts">
/** Demand: what the setting asks for, per workload class: a month, the average and the busiest second. */
import type { ScaleEvaluation } from '#lib/scalability/scale-evaluation.ts';
import { figure } from '../figures.ts';
import type { ScaleCopy } from '../page-copy.ts';

let { evaluation, copy, locale }: { evaluation: ScaleEvaluation; copy: ScaleCopy; locale: string } = $props();

const demand = $derived(evaluation.demand);
const busiest = $derived(Math.max(...demand.classes.map((entry) => entry.perSecondPeak), 1e-9));
</script>

<p>{copy.demandLead}</p>
<div class="plate">
	<span class="cell-label">{copy.demandChart}</span>
	<ul class="meters" aria-label={copy.demandChart}>
		{#each demand.classes as entry (entry.workloadClass)}
			<li data-off={entry.supported ? undefined : 'true'}>
				<span class="meter-name">{copy.classes[entry.workloadClass]}</span>
				<span class="meter" aria-hidden="true">
					<span class="fill peak" style:--w={entry.perSecondPeak / busiest}></span>
					<span class="fill mean" style:--w={entry.perSecondAverage / busiest}></span>
				</span>
				<span class="meter-figure">
					{figure(entry.perSecondPeak, locale)}
					{copy.perSecond}
					{#if !entry.supported}<span class="tag" data-kind="unsupported">{copy.outcomeUnsupported}</span>{/if}
				</span>
			</li>
		{/each}
	</ul>
	<p class="legend"><span class="key peak"></span>{copy.peak} <span class="key mean"></span>{copy.average}</p>
</div>

<div class="scroll">
	<table>
		<thead>
			<tr>
				<th scope="col">{copy.workloadClass}</th>
				<th scope="col">{copy.perMonth}</th>
				<th scope="col">{copy.averagePerSecond}</th>
				<th scope="col">{copy.peakPerSecond}</th>
				<th scope="col">{copy.inFlight}</th>
			</tr>
		</thead>
		<tbody>
			{#each demand.classes as entry (entry.workloadClass)}
				<tr>
					<th scope="row">{copy.classes[entry.workloadClass]}</th>
					<td>{figure(entry.perMonth, locale)}</td>
					<td>{figure(entry.perSecondAverage, locale)}</td>
					<td>{figure(entry.perSecondPeak, locale)}</td>
					<td>{entry.supported ? figure(entry.inFlightAtPeak, locale) : copy.outcomeUnsupported}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p class="muted">
	<span class="tag" data-kind="modelled">{copy.kinds.modelled}</span>
	{copy.demandNote.replace('{ratio}', figure(demand.peakToAverage, locale))}
</p>

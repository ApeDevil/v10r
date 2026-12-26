<script lang="ts">
/**
 * Flow: where each class's work goes, tier by tier, and how much of it ends at the edge. A cell's
 * shade grows with the month's count on a log scale, so a tier that carries little still shows.
 */
import type { ScaleEvaluation } from '#lib/scalability/scale-evaluation.ts';
import { figure, share } from '../figures.ts';
import type { ArchitectureFacts, ScaleCopy } from '../page-copy.ts';

let {
	evaluation,
	facts,
	copy,
	term,
	locale,
}: {
	evaluation: ScaleEvaluation;
	facts: ArchitectureFacts;
	copy: ScaleCopy;
	term: (text: string) => string;
	locale: string;
} = $props();

const flow = $derived(evaluation.flow);
const most = $derived(Math.max(...flow.flows.map((entry) => entry.perMonth), 1));
const cell = (workloadClass: string, tier: string) =>
	flow.flows.find((entry) => entry.workloadClass === workloadClass && entry.tier === tier);
const shade = (value: number) => (value <= 0 ? 0 : Math.max(0.08, Math.log10(1 + value) / Math.log10(1 + most)));
const classes = $derived(evaluation.demand.classes.filter((entry) => entry.supported));
</script>

<p>{copy.flowLead}</p>
{#if flow.edgeShare !== null}
	<p class="headline">
		<strong>{share(flow.edgeShare, locale)}</strong>
		{copy.flowEdge}
		<span class="tag" data-kind="modelled">{copy.kinds.modelled}</span>
	</p>
{:else}
	<p class="muted">{copy.flowNoEdge}</p>
{/if}

<div class="scroll">
	<table class="flow">
		<caption class="sr-only">{copy.flowCaption}</caption>
		<thead>
			<tr>
				<th scope="col">{copy.workloadClass}</th>
				{#each copy.tiers as tier (tier.id)}
					<th scope="col">{tier.label}</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each classes as entry (entry.workloadClass)}
				<tr>
					<th scope="row">{copy.classes[entry.workloadClass]}</th>
					{#each copy.tiers as tier (tier.id)}
						{@const found = cell(entry.workloadClass, tier.id)}
						<td style:--shade={found ? shade(found.perMonth) : 0} data-empty={found ? undefined : 'true'}>
							{#if found}
								<span class="flow-month">{figure(found.perMonth, locale)}</span>
								<span class="flow-unit">{figure(found.perUnit, locale)} {copy.perUnit}</span>
							{:else}
								<span aria-label={copy.flowNone}>·</span>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p class="muted">{copy.flowNote}</p>
<dl class="flows">
	<div><dt>{copy.flowRequest}</dt><dd>{term(facts.flows.request)}</dd></div>
	<div><dt>{copy.flowData}</dt><dd>{term(facts.flows.data)}</dd></div>
	<div><dt>{copy.flowCompute}</dt><dd>{term(facts.flows.compute)}</dd></div>
</dl>

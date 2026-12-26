<script lang="ts">
/**
 * Resilience: what became of the offered demand (served, refused, unsupported, and what is served
 * degraded), which allowances the month spends and when, and what losing a host, a region or the
 * database does. Only served is served.
 */
import type { ScaleEvaluation } from '#lib/scalability/scale-evaluation.ts';
import { figure, share } from '../figures.ts';
import type { ScaleCopy } from '../page-copy.ts';

let {
	evaluation,
	copy,
	term,
	locale,
}: { evaluation: ScaleEvaluation; copy: ScaleCopy; term: (text: string) => string; locale: string } = $props();

const resilience = $derived(evaluation.resilience);
const labelOf = (id: string) => term(evaluation.capacity.resources.find((entry) => entry.id === id)?.label ?? id);
const DAYS = 730 / 24;
</script>

<p>{copy.resilienceLead}</p>
<ul class="outcomes">
	{#each resilience.outcomes as outcome (outcome.workloadClass)}
		{@const offered = Math.max(outcome.offered, 1e-12)}
		<li>
			<span class="meter-name">{copy.classes[outcome.workloadClass]}</span>
			<span class="stack" role="img" aria-label="{copy.outcomeServed} {share(outcome.served.value / offered, locale)}">
				<span class="part" data-part="served" style:--w={outcome.served.value / offered}></span>
				<span class="part" data-part="refused" style:--w={outcome.refused / offered}></span>
				<span class="part" data-part="unsupported" style:--w={outcome.unsupported / offered}></span>
			</span>
			<span class="meter-figure">
				{figure(outcome.served.value, locale)} / {figure(outcome.offered, locale)}
				{#if outcome.refused > 0}<span class="tag" data-kind="refused">{copy.outcomeRefused} {figure(outcome.refused, locale)}</span>{/if}
				{#if outcome.unsupported > 0}<span class="tag" data-kind="unsupported">{copy.outcomeUnsupported}</span>{/if}
				{#if outcome.degradedBy.length > 0}<span class="tag" data-kind="degraded">{copy.outcomeDegraded}</span>{/if}
				{#if outcome.peakServedShare < 1}<span class="tag" data-kind="refused">{copy.peakServed} {share(outcome.peakServedShare, locale)}</span>{/if}
			</span>
		</li>
	{/each}
</ul>
<p class="legend">
	<span class="key" data-part="served"></span>{copy.outcomeServed}
	<span class="key" data-part="refused"></span>{copy.outcomeRefused}
	<span class="key" data-part="unsupported"></span>{copy.outcomeUnsupported}
</p>

<h3>{copy.spentHeading}</h3>
{#if resilience.spent.length === 0}
	<p class="muted">{copy.spentNone}</p>
{:else}
	<ul class="figures">
		{#each resilience.spent as spent (spent.allowance)}
			<li>
				<span class="tag" data-kind="consequence" data-severity={spent.consequence}>{copy.consequences[spent.consequence]}</span>
				<strong>{labelOf(spent.allowance)}</strong>
				{copy.lastsDays.replace('{days}', figure(Math.min(1, spent.lastsShareOfMonth) * DAYS, locale))}
				<span class="muted">{term(spent.whenSpent)}</span>
				{#if spent.affectedClasses.length > 0}
					<span>{copy.affects} {spent.affectedClasses.map((entry) => copy.classes[entry]).join(', ')}</span>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<h3>{copy.failureHeading}</h3>
<ul class="figures">
	{#each resilience.failureCases as failure (failure.failure)}
		<li>
			<strong>{copy.failures[failure.failure]}</strong>
			{#if failure.failedClasses.length > 0}
				<span class="tag" data-kind="refused">{copy.fails} {failure.failedClasses.map((entry) => copy.classes[entry]).join(', ')}</span>
			{:else}
				<span class="tag" data-kind="served">{copy.nothingFails}</span>
			{/if}
			{#if failure.peakHostUtilisation !== null}
				<span>{copy.hostsAtPeak} {share(failure.peakHostUtilisation, locale)}</span>
			{/if}
			<span class="muted">{term(failure.note)}</span>
		</li>
	{/each}
</ul>

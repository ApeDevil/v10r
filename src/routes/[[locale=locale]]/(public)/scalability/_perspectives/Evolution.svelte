<script lang="ts">
/**
 * Evolution: every transition that leaves the evaluated profile, expanding and simplifying alike,
 * its criteria read against the measures the setting produces (below, within or above the range
 * where a cost step or a failure mode begins), the profiles that can serve every offered class, and
 * the levers the setting pulled.
 */
import type { ScaleEvaluation } from '#lib/scalability/scale-evaluation.ts';
import { band, figure } from '../figures.ts';
import type { ScaleCopy } from '../page-copy.ts';

let {
	evaluation,
	copy,
	term,
	locale,
}: { evaluation: ScaleEvaluation; copy: ScaleCopy; term: (text: string) => string; locale: string } = $props();

const evolution = $derived(evaluation.evolution);
/** A range strip runs from half the range's low end to twice its high end, log scale. */
const place = (value: number, low: number, high: number) => {
	const from = Math.log10(Math.max(low / 2, 1e-9));
	const to = Math.log10(Math.max(high * 2, low / 2 + 1e-9));
	return Math.min(1, Math.max(0, (Math.log10(Math.max(value, 1e-9)) - from) / (to - from)));
};
</script>

<p>{copy.evolutionLead}</p>
<ul class="criteria">
	{#each evolution.criteria as criterion, index (index)}
		<li data-position={criterion.position ?? undefined}>
			<div class="resource-head">
				<span class="tag" data-kind={criterion.direction}>{criterion.direction === 'expands' ? copy.expands : copy.simplifies}</span>
				<strong>{copy.architectures[criterion.to]}</strong>
				<span class="tag" data-kind="constraint">{copy.constraints[criterion.constraint]}</span>
				<span class="tag" data-kind={criterion.criterionKind}>{copy.kinds[criterion.criterionKind]}</span>
			</div>
			<p>{term(criterion.signal)}</p>
			{#if criterion.range && criterion.value}
				{@const range = criterion.range}
				<span class="strip" role="img" aria-label="{copy.positions[criterion.position ?? 'within']}: {figure(criterion.value.value, locale)} {term(range.unit)}">
					<span class="span" style:--from={place(range.low, range.low, range.high)} style:--to={place(range.high, range.low, range.high)}></span>
					<span class="marker" style:--at={place(criterion.value.value, range.low, range.high)}></span>
				</span>
				<p class="muted">
					{copy.now} <strong>{figure(criterion.value.value, locale)}</strong>
					· {copy.range} {band(range.low, range.high, locale)} {term(range.unit)}
					· <strong>{copy.positions[criterion.position ?? 'within']}</strong>
				</p>
			{:else if criterion.range}
				<p class="muted">{copy.range} {band(criterion.range.low, criterion.range.high, locale)} {term(criterion.range.unit)} · {copy.notComputed}</p>
			{:else}
				<p class="muted">{copy.yesOrNo}</p>
			{/if}
		</li>
	{:else}
		<li>{copy.noTransitions}</li>
	{/each}
</ul>

<h3>{copy.servingAllHeading}</h3>
<p>{evolution.servingAllClasses.map((id) => copy.architectures[id]).join(' · ')}</p>
{#if evolution.levers.length > 0}
	<h3>{copy.leversHeading}</h3>
	<ul class="figures">
		{#each evolution.levers as lever (lever.lever)}
			<li><strong>{copy.levers[lever.lever]}</strong> {figure(lever.value, locale)} · {copy.strategies[lever.strategy]}</li>
		{/each}
	</ul>
{/if}

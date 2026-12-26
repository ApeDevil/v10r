<script lang="ts">
/**
 * Capacity: every resource the setting meets, how much of it the month or the busiest hour uses,
 * and how far the whole demand may grow before it binds. A meter is drawn to twice the limit, so the
 * limit sits at its middle; the pale span is the uncertainty band. A resource without a stated
 * limit has no meter: unknown stays unknown.
 */
import type { ScaleEvaluation } from '#lib/scalability/scale-evaluation.ts';
import { band, factor, figure, share } from '../figures.ts';
import type { ScaleCopy } from '../page-copy.ts';

let {
	evaluation,
	copy,
	term,
	locale,
}: { evaluation: ScaleEvaluation; copy: ScaleCopy; term: (text: string) => string; locale: string } = $props();

const capacity = $derived(evaluation.capacity);
const bottleneck = $derived(capacity.bottleneck);
const at = (value: number) => Math.min(1, Math.max(0, value / 2));
</script>

<p>{copy.capacityLead}</p>
{#if bottleneck}
	<p class="headline" data-binding={bottleneck.binding ? 'true' : undefined}>
		{bottleneck.binding ? copy.capacityBinding : copy.capacityFirst}
		<strong>{term(capacity.resources.find((entry) => entry.id === bottleneck.resource)?.label ?? '')}</strong>
		·
		{copy.headroom}
		<strong>{factor(bottleneck.headroomFactor.value, locale)}</strong>
		<span class="muted">({band(bottleneck.headroomFactor.low, bottleneck.headroomFactor.high, locale, factor)})</span>
		<span class="tag" data-kind={bottleneck.headroomFactor.kind}>{copy.kinds[bottleneck.headroomFactor.kind]}</span>
	</p>
	{#if bottleneck.candidates.length > 1}
		<p class="muted">{copy.capacityCandidates.replace('{count}', String(bottleneck.candidates.length))}</p>
	{/if}
{:else}
	<p class="headline">{copy.capacityNone}</p>
{/if}

<ul class="resources">
	{#each capacity.resources as resource (resource.id)}
		<li data-bottleneck={bottleneck?.resource === resource.id ? 'true' : undefined}>
			<div class="resource-head">
				<span class="resource-name">{term(resource.label)}</span>
				<span class="tag" data-kind="constraint">{copy.constraints[resource.constraint]}</span>
				<span class="muted">{resource.window === 'month' ? copy.windowMonth : copy.windowPeak}</span>
			</div>
			{#if resource.utilisation}
				{@const u = resource.utilisation}
				<span class="meter wide" role="img" aria-label="{copy.used} {share(u.value, locale)}">
					<span class="span" style:--from={at(u.low)} style:--to={at(u.high)}></span>
					<span class="fill" data-over={u.value > 1 ? 'true' : undefined} style:--w={at(u.value)}></span>
					<span class="limit-mark" aria-hidden="true"></span>
				</span>
			{/if}
			<p class="resource-figures">
				<span>
					{copy.used}
					<strong>{figure(resource.used.value, locale)}</strong>
					{term(resource.used.unit)}
					<span class="tag" data-kind={resource.used.kind}>{copy.kinds[resource.used.kind]}</span>
				</span>
				{#if resource.limit}
					<span>
						{copy.limit}
						<strong>{figure(resource.limit.value, locale)}</strong>
						<span class="tag" data-kind={resource.limit.kind}>{copy.kinds[resource.limit.kind]}</span>
					</span>
				{:else}
					<span>{copy.limit} <span class="tag" data-kind="unknown">{copy.kinds.unknown}</span></span>
				{/if}
				{#if resource.utilisation}
					<span>{copy.utilisation} <strong>{share(resource.utilisation.value, locale)}</strong></span>
				{/if}
				{#if resource.headroomFactor}
					<span>
						{copy.headroom}
						<strong>{factor(resource.headroomFactor.value, locale)}</strong>
					</span>
				{/if}
				{#if resource.consequence}
					<span class="tag" data-kind="consequence" data-severity={resource.consequence}>
						{copy.consequences[resource.consequence]}
					</span>
				{/if}
			</p>
		</li>
	{/each}
</ul>
<p class="muted">{copy.capacityNote}</p>

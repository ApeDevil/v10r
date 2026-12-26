<script lang="ts">
/**
 * The bottleneck laboratory's two comparisons: the configured setting beside each mitigation on the
 * same profile, and the same mix on every reference architecture. A row says what binds first, how
 * far the demand could grow before it does, what share of it is served, the list-priced month and
 * the standing parts it takes. A mitigation the profile cannot take says why instead.
 */
import type { LaboratoryReading, LaboratoryRow, OutcomeSummary } from '#lib/scalability/bottleneck-laboratory.ts';
import { factor, money, share } from '../figures.ts';
import type { ScaleCopy } from '../page-copy.ts';

let {
	reading,
	copy,
	term,
	locale,
	currency,
}: { reading: LaboratoryReading; copy: ScaleCopy; term: (text: string) => string; locale: string; currency: string } =
	$props();

const best = (rows: LaboratoryRow<string>[]) =>
	Math.max(
		...rows.flatMap((row) =>
			'summary' in row && row.summary.bottleneck ? [row.summary.bottleneck.headroomFactor.value] : [],
		),
		0,
	);
</script>

{#snippet cells(summary: OutcomeSummary, top: number)}
	<td>
		{#if summary.bottleneck}
			{term(summary.bottleneck.label)}
		{:else}
			{copy.capacityNone}
		{/if}
	</td>
	<td data-best={summary.bottleneck && summary.bottleneck.headroomFactor.value === top && top > 0 ? 'true' : undefined}>
		{summary.bottleneck ? factor(summary.bottleneck.headroomFactor.value, locale) : '∞'}
	</td>
	<td data-short={summary.servedShare < 0.9995 ? 'true' : undefined}>
		{share(summary.servedShare, locale)}{#if summary.unsupported > 0}<span class="tag" data-kind="unsupported">{copy.outcomeUnsupported}</span>{/if}
	</td>
	<td>
		{summary.total === null ? copy.kinds.unknown : money(summary.total, locale, currency)}{#if summary.coverage === 'partial'}<span class="tag" data-kind="floor">{copy.economicsFloor}</span>{/if}
	</td>
	<td>{summary.standingUnits}</td>
{/snippet}

{#snippet head(first: string)}
	<thead>
		<tr>
			<th scope="col">{first}</th>
			<th scope="col">{copy.bindsFirst}</th>
			<th scope="col">{copy.headroom}</th>
			<th scope="col">{copy.servedShare}</th>
			<th scope="col">{copy.listMonth}</th>
			<th scope="col">{copy.standingParts}</th>
		</tr>
	</thead>
{/snippet}

<h3>{copy.mitigationsHeading}</h3>
<p class="muted">{copy.mitigationsNote}</p>
<div class="scroll">
	<table class="compare">
		{@render head(copy.mitigation)}
		<tbody>
			{#each reading.mitigations as row (row.id)}
				<tr data-row={row.id}>
					<th scope="row">
						<span class="glyph" data-strategy={row.id} aria-hidden="true"></span>
						{copy.mitigations[row.id]}
					</th>
					{#if 'summary' in row}
						{@render cells(row.summary, best(reading.mitigations))}
					{:else if 'unavailable' in row}
						<td colspan="5" class="muted">{row.unavailable === 'no-hosts' ? copy.unavailableNoHosts : copy.unavailableNothingCacheable}</td>
					{:else}
						<td colspan="5" class="muted">{row.problems.map((problem) => term(problem.message)).join('; ')}</td>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<h3>{copy.alternativesHeading}</h3>
<p class="muted">{copy.alternativesNote}</p>
<div class="scroll">
	<table class="compare">
		{@render head(copy.architecture)}
		<tbody>
			{#each reading.alternatives as row (row.id)}
				<tr data-row={row.id} data-selected={row.id === reading.setting.architecture ? 'true' : undefined}>
					<th scope="row">{copy.architectures[row.id]}</th>
					{#if 'summary' in row}
						{@render cells(row.summary, best(reading.alternatives))}
					{:else if 'problems' in row}
						<td colspan="5" class="muted">{row.problems.map((problem) => term(problem.message)).join('; ')}</td>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
</div>

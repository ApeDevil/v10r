<script lang="ts">
import { Badge } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { filledCopy } from '#lib/i18n/resolved-copy.ts';
import type { AssessedTrend } from '#lib/server/trends/index.ts';
import type { ReadinessCriterion } from '#lib/trends/trend-assessment.ts';
import type { TrendsCopy } from '../page-copy.ts';
import { dayText } from './day-text.ts';

let { trend, copy, locale }: { trend: AssessedTrend; copy: TrendsCopy; locale: string } = $props();

const assessment = $derived(trend.entry.assessment);
const outcome = $derived(trend.entry.readiness.outcome);
const criteria = $derived(
	(Object.keys(assessment.criteria) as ReadinessCriterion[]).map((id) => ({ id, ...assessment.criteria[id] })),
);
const today = $derived([
	{
		name: copy.aspect.availability,
		level: copy.availability[assessment.availability.level],
		...reason('availability'),
	},
	{ name: copy.aspect.maturity, level: copy.maturity[assessment.maturity.level], ...reason('maturity') },
	{ name: copy.aspect.attention, level: copy.attention[assessment.attention.level], ...reason('attention') },
]);

function reason(aspect: 'availability' | 'maturity' | 'attention') {
	const { basis, sources } = assessment[aspect];
	return { basis, sources };
}
const numberOf = (source: string) => assessment.sources.findIndex(({ id }) => id === source) + 1;
const day = (date: string) => dayText(date, locale);
</script>

{#snippet cited(sources: string[])}
	{#each sources as source (source)}<a
			class="cite"
			href="#{trend.id}-{source}"
			aria-label="{copy.sources} {numberOf(source)}">[{numberOf(source)}]</a>{/each}
{/snippet}

<article id={trend.id} aria-labelledby="{trend.id}-title">
	<header>
		<h3 id="{trend.id}-title" lang="en">{assessment.title}</h3>
		<Badge variant={outcome === 'watch' ? 'muted' : 'success'}>{copy.readiness[outcome]}</Badge>
		<Badge variant={assessment.hype.level === 'low' ? 'muted' : 'warning'}>{copy.hype[assessment.hype.level]}</Badge>
	</header>
	<p lang="en">{assessment.summary}</p>

	<div class="pair">
		<div>
			<h4>{copy.claimed}</h4>
			<p lang="en">{assessment.hype.claimed}</p>
		</div>
		<div>
			<h4>{copy.shown}</h4>
			<p lang="en">{assessment.hype.shown}</p>
			{@render cited(assessment.hype.sources)}
		</div>
	</div>

	<dl class="today">
		{#each today as { name, level } (name)}
			<div>
				<dt>{name}</dt>
				<dd>{level}</dd>
			</div>
		{/each}
	</dl>

	<p class="criteria-line">
		<strong>
			{filledCopy(copy.criteriaMet, {
				met: criteria.filter(({ status }) => status === 'met').length,
				all: criteria.length,
			})}
		</strong>
		{#each criteria as { id, status } (id)}
			<span data-status={status}>{copy.aspect[id]}: {copy.finding[status]}</span>
		{/each}
	</p>

	<details>
		<summary>{copy.details}</summary>

		<h4>{copy.useCase}</h4>
		<p lang="en">{assessment.useCase}</p>

		<h4>{copy.criteriaHeading}</h4>
		<ul class="findings">
			{#each criteria as finding (finding.id)}
				<li data-status={finding.status}>
					<strong>{copy.aspect[finding.id]}: {copy.finding[finding.status]}</strong>
					<p><span lang="en">{finding.reason}</span> {@render cited(finding.sources)}</p>
					{#if finding.status !== 'met'}
						<p>{copy.evidenceNeeded}: <span lang="en">{finding.evidenceNeeded}</span></p>
					{/if}
				</li>
			{/each}
		</ul>

		<h4>{filledCopy(copy.onTheDay, { date: day(trend.entry.date) })}</h4>
		<ul class="findings">
			{#each today as { name, level, basis, sources } (name)}
				<li>
					<strong>{name}: {level}</strong>
					<p><span lang="en">{basis}</span> {@render cited(sources)}</p>
				</li>
			{/each}
		</ul>

		<h4>{copy.limitations}</h4>
		<ul class="plain" lang="en">
			{#each assessment.limitations as limitation (limitation)}<li>{limitation}</li>{/each}
		</ul>

		<h4>{copy.forecast}</h4>
		<p lang="en"><strong>{assessment.forecast.statement}</strong></p>
		<p>
			{filledCopy(copy.range, { from: day(assessment.forecast.earliest), to: day(assessment.forecast.latest) })} ·
			{copy.confidence[assessment.forecast.confidence]}
		</p>
		<p>
			{copy.basis}: <span lang="en">{assessment.forecast.basis}</span>
			{@render cited(assessment.forecast.sources)}
		</p>

		<h4>{copy.sources}</h4>
		<ol class="sources">
			{#each assessment.sources as source (source.id)}
				<li id="{trend.id}-{source.id}">
					<a href={source.url} rel="noopener external" lang="en">{source.title}</a>, {source.publisher}.
					{copy.standing[source.standing]},
					{source.published ? filledCopy(copy.published, { date: day(source.published) }) : copy.undated},
					{filledCopy(copy.read, { date: day(source.read) })}.
				</li>
			{/each}
		</ol>

		<p>
			{copy.assessedOn}
			{#each trend.assessedOn as date, index (date)}{index > 0 ? ', ' : ''}<a
					href={localizeHref(`/trends/${date}`)}>{day(date)}</a>{/each}
		</p>
	</details>
</article>

<style>
	article {
		display: grid;
		gap: var(--spacing-3);
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		scroll-margin-top: var(--spacing-4);
	}
	header {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-3);
		align-items: center;
	}
	h3 {
		margin: 0;
		font-size: var(--text-h3);
	}
	h4 {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: 600;
		color: var(--color-muted);
	}
	p {
		max-width: 78ch;
		margin: 0;
	}
	a {
		color: var(--color-primary);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
		gap: var(--spacing-3) var(--spacing-5);
	}
	.pair > div {
		padding-inline-start: var(--spacing-3);
		border-inline-start: 3px solid var(--color-border);
	}
	.pair > div + div {
		border-inline-start-color: var(--color-success);
	}
	.today {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-5);
		margin: 0;
		font-size: var(--text-sm);
	}
	dt {
		color: var(--color-muted);
	}
	dd {
		margin: 0;
		font-weight: 600;
	}
	.criteria-line {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-4);
		max-width: none;
		font-size: var(--text-sm);
	}
	[data-status='met'] {
		--finding: var(--color-success);
	}
	[data-status='unmet'] {
		--finding: var(--color-error);
	}
	.criteria-line [data-status] {
		color: var(--finding, var(--color-muted));
	}
	summary {
		min-height: 2.75rem;
		align-content: center;
		cursor: pointer;
		font-weight: 600;
		color: var(--color-primary);
	}
	summary:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
	details h4 {
		margin-block: var(--spacing-4) var(--spacing-1);
	}
	.findings {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.findings li {
		padding-inline-start: var(--spacing-3);
		border-inline-start: 3px solid var(--finding, var(--color-border));
	}
	.plain,
	.sources {
		display: grid;
		gap: var(--spacing-1);
		max-width: 78ch;
		margin: 0;
		padding-inline-start: var(--spacing-5);
	}
	.plain {
		list-style: disc;
	}
	.sources {
		list-style: decimal;
		font-size: var(--text-sm);
		overflow-wrap: anywhere;
	}
	.cite {
		padding-inline: 0.2em;
		font-size: var(--text-xs);
		text-decoration: none;
	}
</style>

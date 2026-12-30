<script lang="ts">
import { EmptyState, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Badge } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { filledCopy } from '#lib/i18n/resolved-copy.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	horizonWindow,
	openingHorizon,
	readerDay,
	statusOn,
	TREND_HORIZONS,
	type TrendHorizon,
	withinAWeek,
} from '#lib/trends/trend-horizon.ts';
import { dayText } from './_components/day-text.ts';
import EditionChanges from './_components/EditionChanges.svelte';
import HorizonForecasts from './_components/HorizonForecasts.svelte';
import MaturityMap from './_components/MaturityMap.svelte';
import TrendArticle from './_components/TrendArticle.svelte';

let { data } = $props();
const copy = $derived(data.copy);
const locale = $derived(data.locale ?? 'en');
const outlook = $derived(data.outlook);
const day = (date: string) => dayText(date, locale);

let readersToday = $state<string>();
let chosen = $state<TrendHorizon>();
let scripted = $state(false);

const today = $derived(readersToday ?? outlook?.newest ?? '');
const news = $derived(outlook?.newsOfTheWeek.filter(({ date }) => withinAWeek(date, today)) ?? []);
const horizons = $derived(TREND_HORIZONS.map((id) => ({ id, period: horizonWindow(id, today) })));
const open = $derived(outlook?.forecasts.filter(({ status }) => status === 'pending' || status === 'unresolved') ?? []);
const current = $derived(
	chosen ??
		openingHorizon(
			open.map(({ latest }) => latest),
			today,
		),
);
const record = $derived(
	(outlook?.forecasts ?? [])
		.map((forecast) => ({
			...forecast,
			status: statusOn(forecast.status, forecast.original.forecast.latest, today),
			outcome: forecast.outcomes.at(-1)?.outcome,
		}))
		.filter(({ status }) => status !== 'pending'),
);
const firstDeadline = $derived(open.map(({ original }) => original.forecast.latest).sort()[0]);

function follow() {
	const id = decodeURIComponent(location.hash.slice(1));
	const horizon = TREND_HORIZONS.find((it) => it === id);
	if (horizon) chosen = horizon;
	const target = id ? document.getElementById(id) : null;
	const details = target?.closest('details') ?? target?.querySelector('details');
	if (!details || details.open) return;
	details.open = true;
	target?.scrollIntoView();
}

$effect(() => {
	readersToday = readerDay(new Date(), data.outlook?.newest ?? '');
	scripted = true;
	follow();
});
</script>

<svelte:head>
	<meta name="description" content={copy.description} />
</svelte:head>

<svelte:window onhashchange={follow} />

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={copy.title}
		description={copy.description}
		breadcrumbs={[{ label: m.nav_home(), href: '/' }, { label: copy.title }]}
	/>

	{#if !outlook}
		<EmptyState icon="i-lucide-telescope" title={copy.noneTitle} description={copy.noneText} />
	{:else}
		<p class="muted">
			{filledCopy(copy.asOf, { date: day(outlook.newest) })}
			{#if locale !== 'en'}<br />{copy.languageNote}{/if}
		</p>

		<section aria-labelledby="week">
			<h2 id="week">{copy.weekHeading}</h2>
			{#if news.length === 0}<p class="muted">{copy.weekNone}</p>{/if}
			{#each news.length > 0 ? news : outlook.newsOfTheWeek.slice(0, 1) as edition (edition.date)}
				<p class="edition-date">
					<a href={localizeHref(`/trends/${edition.date}`)}>{day(edition.date)}</a>
				</p>
				<EditionChanges news={edition} {copy} {locale} />
			{/each}
		</section>

		<section aria-labelledby="horizon">
			<h2 id="horizon">{copy.horizonHeading}</h2>
			<p>{copy.horizonLead}</p>
			<nav class="horizons" aria-label={copy.horizonChoose}>
				{#each horizons as { id, period } (id)}
					<a href="#{id}" aria-current={id === current ? 'true' : undefined}>
						<strong>{copy.horizon[id]}</strong>
						<span>{filledCopy(copy.range, { from: day(period.earliest), to: day(period.latest) })}</span>
					</a>
				{/each}
			</nav>
			<div class="periods" data-scripted={scripted ? 'true' : undefined}>
				{#each horizons as { id, period } (id)}
					<section
						{id}
						class="period"
						data-on={id === current ? 'true' : undefined}
						aria-label={copy.horizon[id]}
					>
						<HorizonForecasts forecasts={open} {period} {today} {copy} {locale} />
					</section>
				{/each}
			</div>
		</section>

		<section aria-labelledby="map">
			<h2 id="map">{copy.mapHeading}</h2>
			<p>{copy.mapLead}</p>
			<MaturityMap trends={outlook.trends} {copy} />
		</section>

		<section aria-labelledby="technologies">
			<h2 id="technologies">{copy.listHeading}</h2>
			<p>{copy.listLead}</p>
			<div class="articles">
				{#each outlook.trends as trend (trend.id)}<TrendArticle {trend} {copy} {locale} />{/each}
			</div>
		</section>

		<section aria-labelledby="record">
			<h2 id="record">{copy.recordHeading}</h2>
			{#if record.length === 0}
				<p class="muted">{filledCopy(copy.recordEmpty, { date: firstDeadline ? day(firstDeadline) : '' })}</p>
			{:else}
				<ul class="rows">
					{#each record as { id, trend, title, original, status, outcome } (id)}
						<li>
							<p>
								<strong lang="en">{original.forecast.statement}</strong>
								<Badge variant={status === 'as-predicted' ? 'success' : 'muted'}>{copy.status[status]}</Badge>
							</p>
							<p class="muted">
								{day(original.date)}: {filledCopy(copy.range, {
									from: day(original.forecast.earliest),
									to: day(original.forecast.latest),
								})}
							</p>
							{#if outcome}
								<p lang="en">{outcome.basis}</p>
								<p>
									{#each outcome.sources as source (source.id)}
										<a href={source.url} rel="noopener external" lang="en">{source.title}</a>{' '}
									{/each}
								</p>
							{/if}
							<p><a href="#{trend}" lang="en">{title}</a></p>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<section aria-labelledby="editions">
			<h2 id="editions">{copy.editionsHeading}</h2>
			<p>{outlook.editions.length === 1 ? copy.editionsFirst : copy.editionsLead}</p>
			<ul class="rows">
				{#each outlook.editions as { date, assessments, outcomes } (date)}
					<li>
						<a href={localizeHref(`/trends/${date}`)}>{day(date)}</a>
						<span class="muted">{filledCopy(copy.editionCounts, { assessments, outcomes })}</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</PageContainer>

<style>
	section > h2 {
		margin: var(--spacing-7) 0 var(--spacing-3);
		font-size: var(--text-h2);
	}
	p {
		max-width: 78ch;
		margin: 0 0 var(--spacing-3);
	}
	a {
		color: var(--color-primary);
	}
	.muted {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
	.edition-date {
		margin-top: var(--spacing-3);
		font-size: var(--text-sm);
	}
	.horizons {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: var(--spacing-2);
		margin-bottom: var(--spacing-4);
	}
	.horizons a {
		display: grid;
		gap: var(--spacing-1);
		align-content: start;
		min-height: 2.75rem;
		padding: var(--spacing-3);
		border: 1px solid var(--color-input-border);
		border-radius: var(--radius-control);
		color: var(--color-body);
		text-decoration: none;
	}
	.horizons a:hover {
		border-color: var(--color-primary);
	}
	.horizons a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
	.horizons a[aria-current] {
		background: var(--color-fg);
		color: var(--color-bg);
	}
	.horizons span {
		font-size: var(--text-xs);
	}
	.period {
		scroll-margin-top: 14rem;
	}
	.periods:not([data-scripted]):has(:target) > .period:not(:target),
	.periods:not([data-scripted]):not(:has(:target)) > .period:not([data-on]),
	.periods[data-scripted] > .period:not([data-on]) {
		display: none;
	}
	.articles {
		display: grid;
		gap: var(--spacing-4);
	}
	.rows {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.rows p {
		margin: 0;
	}
	@media (max-width: 720px) {
		.horizons {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>

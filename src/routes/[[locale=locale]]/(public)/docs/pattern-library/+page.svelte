<script lang="ts">
import { BackLink, PageHeader } from '#lib/components/composites/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { Button, Input } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import plates from '../../showcases/showcase-plates.svg?no-inline';
import PatternCard from './_components/PatternCard.svelte';
import { searchPatterns } from './pattern-search.ts';

let { data } = $props();

const copy = $derived(data.copy);
const all = $derived(
	data.areas.flatMap((area) => [...area.first, ...area.rest].map((card) => ({ ...card, area: area.id }))),
);
const maturityName = $derived(new Map(copy.maturities.map((entry) => [entry.id, entry.name])));
const maturitiesInUse = $derived(copy.maturities.filter((entry) => all.some((card) => card.maturity === entry.id)));

let query = $state('');
let area = $state<string | null>(null);
let maturity = $state<string | null>(null);
let liveOnly = $state(false);

const filtering = $derived(query.trim() !== '' || area !== null || maturity !== null || liveOnly);
const found = $derived(
	searchPatterns(
		all.filter(
			(card) =>
				(area === null || card.area === area) &&
				(maturity === null || card.maturity === maturity) &&
				(!liveOnly || card.live !== null),
		),
		query,
	),
);

function clear() {
	query = '';
	area = null;
	maturity = null;
	liveOnly = false;
}
</script>

{#snippet choice(label: string, pressed: boolean, choose: () => void)}
	<Button size="sm" variant={pressed ? 'default' : 'outline'} aria-pressed={pressed} onclick={choose}>{label}</Button>
{/snippet}

{#snippet grid(cards: (typeof all)[number][] | (typeof data.areas)[number]['first'])}
	<ul class="cards">
		{#each cards as card (card.id)}
			<li>
				<PatternCard
					{card}
					{plates}
					maturity={maturityName.get(card.maturity) ?? card.maturity}
					seeLive={copy.seeLive}
					use={copy.use}
				/>
			</li>
		{/each}
	</ul>
{/snippet}

<PageContainer width="wide" class="pt-7">
	<PageHeader
		title={copy.title}
		description={copy.lead}
		breadcrumbs={[{ label: copy.home, href: '/' }, { label: copy.docs, href: '/docs' }, { label: copy.title }]}
	/>

	<search class="finder">
		<label for="pattern-query">{copy.searchLabel}</label>
		<Input id="pattern-query" type="search" bind:value={query} placeholder={copy.searchExample} autocomplete="off" />
		<div class="filters" role="group" aria-label={copy.area}>
			<span>{copy.area}</span>
			{#each data.areas as entry (entry.id)}
				{@render choice(entry.label, area === entry.id, () => (area = area === entry.id ? null : entry.id))}
			{/each}
		</div>
		<div class="filters" role="group" aria-label={copy.maturity}>
			<span>{copy.maturity}</span>
			{#each maturitiesInUse as entry (entry.id)}
				{@render choice(entry.name, maturity === entry.id, () => (maturity = maturity === entry.id ? null : entry.id))}
			{/each}
			{@render choice(copy.live, liveOnly, () => (liveOnly = !liveOnly))}
		</div>
		<details>
			<summary>{copy.legend}</summary>
			<dl>
				{#each copy.maturities as entry (entry.id)}
					<dt>{entry.name}</dt>
					<dd>{entry.means}</dd>
				{/each}
			</dl>
		</details>
		{#if copy.english}<p class="note">{copy.english}</p>{/if}
	</search>

	<p class="tally" aria-live="polite">
		{#if filtering}
			{found.length} / {all.length}
			<Button size="sm" variant="link" onclick={clear}>{copy.clear}</Button>
		{/if}
	</p>

	{#if filtering}
		{#if found.length > 0}{@render grid(found)}{:else}<p>{copy.none}</p>{/if}
	{:else}
		{#each data.areas as entry (entry.id)}
			<section aria-labelledby="area-{entry.id}">
				<h2 id="area-{entry.id}">{entry.label}</h2>
				{@render grid(entry.first)}
				{#if entry.rest.length > 0}
					<details>
						<summary>{entry.more}</summary>
						{@render grid(entry.rest)}
					</details>
				{/if}
			</section>
		{/each}
	{/if}

	<p class="atlas"><a class="focus-ring" href={localizeHref('/ontology')}>{copy.atlas}</a></p>
	<BackLink href="/docs" label={copy.docs} />
</PageContainer>

<style>
	.finder {
		display: grid;
		gap: var(--spacing-4);
	}

	label {
		font-size: var(--text-h3);
		font-weight: 600;
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}

	.filters span {
		flex-basis: 100%;
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	summary {
		width: fit-content;
		padding-block: var(--spacing-3);
		color: var(--color-primary);
		cursor: pointer;
	}

	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--spacing-2) var(--spacing-4);
		margin: 0;
		font-size: var(--text-sm);
		line-height: 1.5;
	}

	dt {
		font-weight: 600;
	}

	dd {
		margin: 0;
	}

	.note {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	.tally {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		min-height: 2.5rem;
		margin: var(--spacing-3) 0;
	}

	section {
		margin-bottom: var(--spacing-7);
	}

	h2 {
		margin: 0 0 var(--spacing-4);
		font-size: var(--text-h2);
		font-weight: 600;
		scroll-margin-top: 5rem;
	}

	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: var(--spacing-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.cards li {
		display: grid;
	}

	details > .cards {
		margin-top: var(--spacing-3);
	}

	.atlas a {
		color: var(--color-primary);
		text-underline-offset: 0.2em;
	}
</style>

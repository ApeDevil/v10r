<script lang="ts">
import Button from '#lib/components/primitives/button/Button.svelte';
import { Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/table/index.ts';
import ToggleGroup from '#lib/components/primitives/toggle-group/ToggleGroup.svelte';
import type { SupplyVariant } from '#lib/desk/supply-log.ts';
import type { Locale } from '#lib/i18n/index.ts';
import { inspectorPhrases, type SupplyInspectorWords } from '#lib/showcases/supply/supply-inspector-words.ts';
import { checkSupplyLog } from '#lib/showcases/supply/supply-log-checks.ts';
import { fillPhrase } from '#lib/showcases/supply/supply-phrases.ts';
import {
	blindSpots,
	pictureFrames,
	SUPPLY_PLACES,
	type SupplyFixture,
	type SupplyPlace,
} from '#lib/showcases/supply/supply-picture.ts';
import SupplyCardItem from './SupplyCardItem.svelte';

interface Props {
	fixtures: Readonly<Partial<Record<SupplyVariant, SupplyFixture>>>;
	words: SupplyInspectorWords;
	locale: Locale;
	follow?: boolean;
}

let { fixtures, words, locale, follow = false }: Props = $props();

const phrases = $derived(inspectorPhrases(words, locale));
const screen = $derived(words.screen);

// svelte-ignore state_referenced_locally
let variant = $state<SupplyVariant>(fixtures.adaptive ? 'adaptive' : 'eager');
let index = $state(0);
let view = $state<'picture' | 'text'>('picture');
let range = $state<'step' | 'all'>('step');
let place = $state<SupplyPlace>('network');

const fixture = $derived(fixtures[variant] ?? fixtures.adaptive ?? fixtures.eager);
const recorded = $derived(fixture?.provenance === 'recorded');
const frames = $derived(fixture ? pictureFrames(fixture) : []);
const violations = $derived(fixture ? checkSupplyLog(fixture.steps.flatMap((s) => s.events)) : []);
const stepCount = $derived(frames.length);
const frame = $derived(frames[Math.min(index, frames.length - 1)]);
const summary = $derived(phrases.summary(frame));
const spots = $derived(blindSpots(frame));
const rows = $derived((range === 'all' ? frames.flatMap((f) => f.changes) : frame.changes).map(phrases.changeRow));

$effect(() => {
	if (follow) index = stepCount - 1;
});

const variantItems = $derived([
	{ value: 'adaptive', label: words.variants.adaptive.name },
	{ value: 'eager', label: words.variants.eager.name },
]);
const viewItems = $derived([
	{ value: 'picture', label: screen.picture },
	{ value: 'text', label: screen.text },
]);
const rangeItems = $derived([
	{ value: 'step', label: screen.thisStep },
	{ value: 'all', label: screen.allSteps },
]);
const placeItems = $derived(SUPPLY_PLACES.map((p) => ({ value: p, label: words.places[p].name })));

function go(next: number) {
	index = Math.max(0, Math.min(frames.length - 1, next));
}

function onStepKey(event: KeyboardEvent) {
	const moves: Record<string, number> = {
		ArrowLeft: index - 1,
		ArrowRight: index + 1,
		Home: 0,
		End: frames.length - 1,
	};
	if (!(event.key in moves)) return;
	event.preventDefault();
	go(moves[event.key]);
}

function setVariant(next: string) {
	if (next === 'adaptive' || next === 'eager') variant = next;
}
</script>

<section class="inspector" aria-label={screen.inspector} data-supply-variant={variant} data-supply-step={frame.step}>
	<p class="fixture" data-evidence={recorded ? 'observed' : 'simulated'}>
		{recorded
			? screen.recorded
			: fillPhrase(screen.fixture, { log: words.variants[fixture?.variant ?? variant].log })}
		{screen.contract}
		<span data-supply-violations={violations.length}>
			{violations.length === 0 ? screen.noViolations : phrases.count('violations', violations.length)}
		</span>.
	</p>

	<div class="controls">
		<div
			class="stepper"
			role="toolbar"
			aria-label={screen.step}
			onkeydown={onStepKey}
			data-supply-stepper
		>
			<Button variant="outline" size="sm" onclick={() => go(index - 1)} aria-disabled={index === 0} aria-label={screen.previous}>
				◀
			</Button>
			<span class="position">
				<strong>{frame.step} · {phrases.stepTitle(frame.title)}</strong>
				<span>{fillPhrase(screen.position, { step: index + 1, count: frames.length })}</span>
			</span>
			<Button
				variant="outline"
				size="sm"
				onclick={() => go(index + 1)}
				aria-disabled={index === frames.length - 1}
				aria-label={screen.next}
			>
				▶
			</Button>
		</div>
		{#if fixtures.adaptive && fixtures.eager}
			<div class="switch" role="group" aria-label={screen.variant}>
				<ToggleGroup bind:value={() => variant, setVariant} items={variantItems} size="sm" />
			</div>
		{/if}
		<div class="switch" role="group" aria-label={screen.view}>
			<ToggleGroup bind:value={() => view, (v) => (view = v === 'text' ? 'text' : 'picture')} items={viewItems} size="sm" />
		</div>
	</div>

	<p class="summary" role="status" aria-live="polite" data-supply-summary>{summary}</p>

	{#if view === 'picture'}
		<div class="place-select" role="group" aria-label={screen.place}>
			<ToggleGroup
				bind:value={() => place, (v) => (place = (SUPPLY_PLACES as readonly string[]).includes(v) ? (v as SupplyPlace) : place)}
				items={placeItems}
				size="sm"
				class="flex-wrap"
			/>
		</div>
		<div class="places" data-selected={place}>
			{#each SUPPLY_PLACES as p (p)}
				{@const cards = frame.cards.filter((c) => c.place === p)}
				<section class="place" data-place={p} aria-labelledby={`supply-place-${p}`}>
					<h3 id={`supply-place-${p}`}>{words.places[p].name}</h3>
					<p class="holds">{words.places[p].holds}</p>
					{#if cards.length === 0}
						<p class="empty">{p === 'network' ? screen.nothingMoved : screen.empty}</p>
					{:else}
						<ul class="cards" aria-labelledby={`supply-place-${p}`}>
							{#each cards as card (card.key)}
								<SupplyCardItem {card} {phrases} />
							{/each}
						</ul>
					{/if}
				</section>
			{/each}
		</div>
	{:else}
		<div class="switch" role="group" aria-label={screen.rows}>
			<ToggleGroup bind:value={() => range, (v) => (range = v === 'all' ? 'all' : 'step')} items={rangeItems} size="sm" />
		</div>
		<Table data-supply-text-view>
			<caption class="caption">{range === 'all' ? screen.everyChange : fillPhrase(screen.changesIn, { step: frame.step })}</caption>
			<Header>
				<Row hoverable={false}>
					{#each words.columns as heading}
						<HeaderCell>{heading}</HeaderCell>
					{/each}
				</Row>
			</Header>
			<Body>
				{#each rows as row}
					<Row hoverable={false}>
						{#each row as value}<Cell>{value}</Cell>{/each}
					</Row>
				{:else}
					<Row hoverable={false}><Cell colspan={7}>{screen.noChange}</Cell></Row>
				{/each}
			</Body>
		</Table>
	{/if}

	<section class="unseen" aria-labelledby="supply-unseen" data-supply-blind-spots={spots.length}>
		<h3 id="supply-unseen">{screen.unseen}</h3>
		<ul>
			{#each spots as spot (spot.key)}
				<li><code>{phrases.item(spot.item)}</code> ({words.places[spot.place].name}): {spot.reason && phrases.reason(spot.reason)}</li>
			{/each}
			{#each words.unseen as line}
				<li>{line}</li>
			{/each}
		</ul>
	</section>

	<section class="legend" aria-labelledby="supply-legend">
		<h3 id="supply-legend">{screen.legend}</h3>
		<dl>
			{#each Object.entries(words.evidence) as [label, { name, meaning }] (label)}
				<div data-evidence={label}><dt>{name}</dt><dd>{meaning}</dd></div>
			{/each}
		</dl>
		<p>{screen.outlines}</p>
	</section>
</section>

<style>
	.inspector {
		display: grid;
		gap: var(--spacing-4);
		min-width: 0;
	}

	.fixture,
	.holds,
	.empty,
	.legend p {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-3);
	}

	.stepper {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
	}

	.stepper :global(button) {
		min-width: 44px;
		min-height: 44px;
	}

	.position {
		display: grid;
		min-width: 12rem;
		font-size: var(--text-fluid-sm);
	}

	.summary {
		padding: var(--spacing-3);
		border-left: 4px solid var(--color-primary);
		background: var(--color-primary-container);
		color: var(--color-on-primary-container);
	}

	.places {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: var(--spacing-3);
	}

	.place {
		display: grid;
		align-content: start;
		gap: var(--spacing-2);
		min-width: 0;
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
	}

	.place h3,
	.unseen h3,
	.legend h3 {
		font-weight: 600;
	}

	.cards {
		display: grid;
		gap: var(--spacing-2);
	}

	.place-select {
		display: none;
	}

	.caption {
		caption-side: top;
		text-align: left;
		padding-bottom: var(--spacing-2);
	}

	.unseen ul {
		list-style: disc;
		padding-left: var(--spacing-5);
		font-size: var(--text-fluid-sm);
	}

	.legend dl {
		display: grid;
		gap: var(--spacing-1);
		font-size: var(--text-fluid-sm);
	}

	.legend dl div {
		display: flex;
		gap: var(--spacing-2);
	}

	.legend dt {
		font-weight: 600;
		min-width: 8rem;
	}

	@media (max-width: 64rem) {
		.place-select {
			display: block;
		}

		.places {
			grid-template-columns: minmax(0, 1fr);
		}

		.places[data-selected='desk'] .place:not([data-place='desk']),
		.places[data-selected='server'] .place:not([data-place='server']),
		.places[data-selected='network'] .place:not([data-place='network']),
		.places[data-selected='storage'] .place:not([data-place='storage']),
		.places[data-selected='runtime'] .place:not([data-place='runtime']) {
			display: none;
		}
	}
</style>

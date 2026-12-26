<script lang="ts">
/**
 * The Cost Engineering Lab: one illustrative month of page views, delivered three ways (a file, a
 * cached render, a render per view), as provider-independent resources first and money last. It runs
 * the shared engine (`#lib/ced/workload-cost.ts`) on the walk a scenario stands for
 * (`#lib/ced/delivery-scenario.ts`) with the one dated price list, in the browser: no request, no
 * function, no model call. The page loads it lazily, so the file every visitor gets does not grow.
 */

import {
	boundedScenario,
	DEFAULT_SCENARIO,
	DELIVERIES,
	type Delivery,
	type DeliveryScenario,
	SCENARIO_BOUNDS,
	walkOfScenario,
} from '#lib/ced/delivery-scenario.ts';
import type priceList from '#lib/ced/prices.json';
import {
	type PriceList,
	pricedTotal,
	resourcesOfWalk,
	type WorkloadCostLine,
	type WorkloadResources,
	workloadCost,
} from '#lib/ced/workload-cost.ts';
import { Body, Button, Cell, Header, HeaderCell, Input, Row, Table } from '#lib/components/primitives/index.ts';
import { formatNumber, formatPercent } from '#lib/i18n/formatting.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import type { CedCopy } from '../page-copy.ts';

interface Props {
	locale: string;
	/** The lab's words, resolved in the build for this locale. */
	copy: CedCopy['lab'];
	/** `#lib/ced/prices.json`, read at build time: its date, sources and assumptions travel with it. */
	prices: PriceList & typeof priceList;
	/** The principle's references the lab stands on, read from the registry at build time. */
	records: { id: string; title: string; why: string }[];
	/** The canonical page that declares the resource-consumption contracts. */
	contractsHref: string | null;
	/** What a translated page says above its English quotes; null on the English page. */
	referenceNote: string | null;
}

let { locale, copy, prices, records, contractsHref, referenceNote }: Props = $props();

/** What the reader typed, per input; the engine bounds it (`boundedScenario`) before it counts. */
const initial = () => ({
	pageViews: String(DEFAULT_SCENARIO.pageViews),
	documentKb: String(DEFAULT_SCENARIO.documentKb),
	assetRequests: String(DEFAULT_SCENARIO.assetRequests),
	assetKb: String(DEFAULT_SCENARIO.assetKb),
	cacheHitRatio: String(DEFAULT_SCENARIO.cacheHitRatio * 100),
	renderCpuMs: String(DEFAULT_SCENARIO.renderCpuMs),
});
let typed = $state(initial());

/** A field left empty or unreadable counts as its default, never as zero. */
const read = (key: Field, scale = 1): number => {
	const value = Number(typed[key]);
	return typed[key] !== '' && Number.isFinite(value) ? value / scale : DEFAULT_SCENARIO[key];
};

const scenario = $derived(
	boundedScenario({
		pageViews: read('pageViews'),
		documentKb: read('documentKb'),
		assetRequests: read('assetRequests'),
		assetKb: read('assetKb'),
		cacheHitRatio: read('cacheHitRatio', 100),
		renderCpuMs: read('renderCpuMs'),
	}),
);

const results = $derived(
	DELIVERIES.map((delivery) => {
		const lines = workloadCost(resourcesOfWalk(walkOfScenario(scenario, delivery)), prices);
		return { delivery, lines, total: pricedTotal(lines) };
	}),
);
const views = $derived(formatNumber(scenario.pageViews, locale, { notation: 'compact' }));

type Field = keyof DeliveryScenario;

/** Each input with its bound; the hit ratio is typed as a percentage. */
const INPUTS: { key: Field; label: keyof CedCopy['lab']; min: number; max: number; step: number }[] = [
	{ key: 'pageViews', label: 'demand', ...SCENARIO_BOUNDS.pageViews },
	{ key: 'documentKb', label: 'document', ...SCENARIO_BOUNDS.documentKb },
	{ key: 'assetRequests', label: 'assets', ...SCENARIO_BOUNDS.assetRequests },
	{ key: 'assetKb', label: 'assetKb', ...SCENARIO_BOUNDS.assetKb },
	{ key: 'cacheHitRatio', label: 'cache', min: 0, max: 100, step: 1 },
	{ key: 'renderCpuMs', label: 'cpu', ...SCENARIO_BOUNDS.renderCpuMs },
];

/** The value the engine counts, which is what was typed unless it was out of bounds. */
const shown = (key: Field): string =>
	key === 'pageViews'
		? views
		: key === 'cacheHitRatio'
			? formatPercent(scenario.cacheHitRatio, locale)
			: formatNumber(scenario[key], locale);

const DELIVERY_NAME: Record<Delivery, keyof CedCopy['lab']> = {
	static: 'deliveryStatic',
	cached: 'deliveryCached',
	dynamic: 'deliveryDynamic',
};

const UNIT_NAME: Record<keyof WorkloadResources, keyof CedCopy['lab']> = {
	invocations: 'unitInvocations',
	activeCpuHours: 'unitCpu',
	cdnRequests: 'unitRequests',
	dataTransferGb: 'unitTransfer',
	originTransferGb: 'unitOrigin',
};

/** A quantity's share of the largest delivery's on its line: the bar beside it. */
const share = (line: number, amount: number) => {
	const largest = Math.max(...results.map((result) => result.lines[line].amount));
	return largest > 0 ? amount / largest : 0;
};

const quantity = (line: WorkloadCostLine) =>
	line.amount === 0
		? '0'
		: formatNumber(line.amount, locale, {
				maximumSignificantDigits: 3,
				notation: line.amount >= 1e6 ? 'compact' : 'standard',
			});

const moneyOf = (value: number | null) =>
	value === null
		? copy.noPrice
		: formatNumber(value, locale, {
				style: 'currency',
				currency: prices.currency,
				...(value >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 }),
			});
</script>

{#snippet lineTable(cell: (line: WorkloadCostLine) => string, priced: boolean)}
	<div class="scroll">
		<Table>
			<Header>
				<Row>
					<HeaderCell>{copy.unit}</HeaderCell>
					{#each results as result (result.delivery)}<HeaderCell class="num">{copy[DELIVERY_NAME[result.delivery]]}</HeaderCell>{/each}
				</Row>
			</Header>
			<Body>
				{#each results[0].lines as line, i (line.unit)}
					<Row>
						<Cell>{copy[UNIT_NAME[line.unit]]}</Cell>
						{#each results as result (result.delivery)}
							<Cell class="num">
								{#if !priced}<span class="bar" data-delivery={result.delivery} style="--share: {share(i, result.lines[i].amount)}"></span>{/if}
								{cell(result.lines[i])}
							</Cell>
						{/each}
					</Row>
				{/each}
				{#if priced}
					<Row>
						<Cell><strong>{copy.total}</strong></Cell>
						{#each results as result (result.delivery)}<Cell class="num"><strong>{moneyOf(result.total)}</strong></Cell>{/each}
					</Row>
				{/if}
			</Body>
		</Table>
	</div>
{/snippet}

<p>{copy.intro}</p>

<fieldset class="inputs">
	<legend>{copy.inputs}</legend>
	{#each INPUTS as input (input.key)}
		<div class="field">
			<div class="field-head">
				<label for="lab-{input.key}">{copy[input.label]}</label>
				<output for="lab-{input.key}">{shown(input.key)}</output>
			</div>
			<Input
				id="lab-{input.key}"
				type="number"
				bind:value={typed[input.key]}
				min={input.min}
				max={input.max}
				step={input.step}
			/>
		</div>
	{/each}
	<div class="actions">
		<Button variant="outline" size="sm" onclick={() => (typed = initial())}>{copy.reset}</Button>
	</div>
</fieldset>

<h3>{copy.resources.replace('{views}', views)}</h3>
{@render lineTable(quantity, false)}
<p class="note">{copy.zeroInvocations}</p>

<h3>{copy.money}</h3>
<p>
	{copy.moneyIntro}
</p>
{@render lineTable((line) => moneyOf(line.cost), true)}
<p class="note">{copy.omitted}</p>
<details>
	<summary>{copy.assumptions}</summary>
	{#if referenceNote}<p class="note">{referenceNote}</p>{/if}
	<ul class="plain" lang="en">
		{#each prices.assumptions as assumption (assumption)}<li>{assumption}</li>{/each}
		{#each prices.sources as source (source)}<li><a href={source} rel="external noopener">{source}</a></li>{/each}
	</ul>
</details>

<h3>{copy.records}</h3>
{#if referenceNote}<p class="note">{referenceNote}</p>{/if}
<ul class="plain">
	{#each records as record (record.id)}
		<li><a href={localizeHref(anatomyHref(record.id))} lang="en">{record.title}</a> <span class="note" lang="en">{record.why}</span></li>
	{/each}
	{#if contractsHref}<li><a href={localizeHref(contractsHref)}>{copy.contracts}</a></li>{/if}
</ul>

<style>
	p {
		margin: 0 0 var(--spacing-3);
	}

	.inputs {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
		gap: var(--spacing-4) var(--spacing-6);
		margin: var(--spacing-4) 0;
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	legend {
		padding: 0 var(--spacing-2);
		font-weight: 600;
	}

	.field {
		display: grid;
		gap: var(--spacing-2);
	}

	.field-head {
		display: flex;
		justify-content: space-between;
		gap: var(--spacing-2);
		font-size: var(--text-sm);
	}

	output {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
	}

	.actions {
		display: flex;
		align-items: end;
	}

	h3 {
		font-size: var(--text-sm);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
		margin: var(--spacing-5) 0 var(--spacing-2);
	}

	.scroll {
		overflow-x: auto;
	}

	.scroll :global(.num) {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.plain {
		margin: 0 0 var(--spacing-3);
		padding-left: var(--spacing-5);
		display: grid;
		gap: var(--spacing-2);
	}

	.note {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}

	details {
		margin: 0 0 var(--spacing-3);
		font-size: var(--text-sm);
	}

	summary {
		cursor: pointer;
	}

	code {
		overflow-wrap: anywhere;
	}
</style>

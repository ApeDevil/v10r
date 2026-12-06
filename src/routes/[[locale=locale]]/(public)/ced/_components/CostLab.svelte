<script lang="ts">
/**
 * The Cost Engineering Lab: one illustrative month of page views, delivered three ways (a file, a
 * cached render, a render per view), as provider-independent resources first and money last. It runs
 * the shared engine (`#lib/ced/workload-cost.ts`) on the walk a scenario stands for
 * (`#lib/ced/delivery-scenario.ts`) with the one dated price list, in the browser: no request, no
 * function, no model call. The file the build writes already holds the default scenario.
 */

import {
	DEFAULT_SCENARIO,
	DELIVERIES,
	DEMAND_LADDER,
	type Delivery,
	type DeliveryScenario,
	SCENARIO_BOUNDS,
	walkOfScenario,
} from '#lib/ced/delivery-scenario.ts';
import priceList from '#lib/ced/prices.json' with { type: 'json' };
import {
	type PriceList,
	pricedTotal,
	resourcesOfWalk,
	type WorkloadResources,
	workloadCost,
} from '#lib/ced/workload-cost.ts';
import { Body, Button, Cell, Header, HeaderCell, Row, Slider, Table } from '#lib/components/primitives/index.ts';
import { formatNumber, formatPercent } from '#lib/i18n/formatting.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import * as m from '#lib/paraglide/messages.js';
import { page } from '$app/state';

interface Props {
	/** The principle's references the lab stands on, read from the registry at build time. */
	records: { id: string; title: string; why: string }[];
	/** The canonical page that declares the resource-consumption contracts. */
	contractsHref: string | null;
}

let { records, contractsHref }: Props = $props();

const prices = priceList as PriceList & typeof priceList;
const locale = $derived(page.data.locale ?? 'en');

let demandStep = $state([DEMAND_LADDER.indexOf(DEFAULT_SCENARIO.pageViews)]);
let documentKb = $state([DEFAULT_SCENARIO.documentKb]);
let assetRequests = $state([DEFAULT_SCENARIO.assetRequests]);
let assetKb = $state([DEFAULT_SCENARIO.assetKb]);
let cacheHitPercent = $state([DEFAULT_SCENARIO.cacheHitRatio * 100]);
let renderCpuMs = $state([DEFAULT_SCENARIO.renderCpuMs]);

const scenario = $derived<DeliveryScenario>({
	pageViews: DEMAND_LADDER[demandStep[0]] ?? DEFAULT_SCENARIO.pageViews,
	documentKb: documentKb[0],
	assetRequests: assetRequests[0],
	assetKb: assetKb[0],
	cacheHitRatio: cacheHitPercent[0] / 100,
	renderCpuMs: renderCpuMs[0],
});

const results = $derived(
	DELIVERIES.map((delivery) => {
		const lines = workloadCost(resourcesOfWalk(walkOfScenario(scenario, delivery)), prices);
		return { delivery, lines, total: pricedTotal(lines) };
	}),
);
const staticTotal = $derived(results[0].total);

function reset() {
	demandStep = [DEMAND_LADDER.indexOf(DEFAULT_SCENARIO.pageViews)];
	documentKb = [DEFAULT_SCENARIO.documentKb];
	assetRequests = [DEFAULT_SCENARIO.assetRequests];
	assetKb = [DEFAULT_SCENARIO.assetKb];
	cacheHitPercent = [DEFAULT_SCENARIO.cacheHitRatio * 100];
	renderCpuMs = [DEFAULT_SCENARIO.renderCpuMs];
}

const DELIVERY_NAME: Record<Delivery, () => string> = {
	static: m.ced_lab_delivery_static,
	cached: m.ced_lab_delivery_cached,
	dynamic: m.ced_lab_delivery_dynamic,
};

const UNIT_NAME: Record<keyof WorkloadResources, () => string> = {
	invocations: m.ced_lab_unit_invocations,
	activeCpuHours: m.ced_lab_unit_cpu,
	cdnRequests: m.ced_lab_unit_requests,
	dataTransferGb: m.ced_lab_unit_transfer,
	originTransferGb: m.ced_lab_unit_origin,
};

const quantity = (value: number) =>
	value === 0
		? '0'
		: formatNumber(value, locale, { maximumSignificantDigits: 3, notation: value >= 1e6 ? 'compact' : 'standard' });

const money = (value: number | null) =>
	value === null
		? m.ced_lab_no_price()
		: formatNumber(value, locale, {
				style: 'currency',
				currency: prices.currency,
				...(value >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 }),
			});

const views = $derived(formatNumber(scenario.pageViews, locale, { notation: 'compact' }));
</script>

<p>{m.ced_lab_intro()}</p>
<p class="note">{m.ced_lab_illustrative()}</p>

<fieldset class="inputs">
	<legend>{m.ced_lab_inputs()}</legend>
	<div class="field">
		<label for="lab-demand">{m.ced_lab_demand()} <output>{views}</output></label>
		<Slider id="lab-demand" bind:value={demandStep} min={0} max={DEMAND_LADDER.length - 1} step={1} valueText={views} />
	</div>
	<div class="field">
		<label for="lab-document">{m.ced_lab_document()} <output>{documentKb[0]}</output></label>
		<Slider id="lab-document" bind:value={documentKb} {...SCENARIO_BOUNDS.documentKb} />
	</div>
	<div class="field">
		<label for="lab-assets">{m.ced_lab_assets()} <output>{assetRequests[0]}</output></label>
		<Slider id="lab-assets" bind:value={assetRequests} {...SCENARIO_BOUNDS.assetRequests} />
	</div>
	<div class="field">
		<label for="lab-asset-kb">{m.ced_lab_asset_kb()} <output>{assetKb[0]}</output></label>
		<Slider id="lab-asset-kb" bind:value={assetKb} {...SCENARIO_BOUNDS.assetKb} />
	</div>
	<div class="field">
		<label for="lab-cache">{m.ced_lab_cache()} <output>{formatPercent(scenario.cacheHitRatio, locale)}</output></label>
		<Slider
			id="lab-cache"
			bind:value={cacheHitPercent}
			min={SCENARIO_BOUNDS.cacheHitRatio.min * 100}
			max={SCENARIO_BOUNDS.cacheHitRatio.max * 100}
			step={1}
			valueText={formatPercent(scenario.cacheHitRatio, locale)}
		/>
	</div>
	<div class="field">
		<label for="lab-cpu">{m.ced_lab_cpu()} <output>{renderCpuMs[0]}</output></label>
		<Slider id="lab-cpu" bind:value={renderCpuMs} {...SCENARIO_BOUNDS.renderCpuMs} />
	</div>
	<div class="actions">
		<Button variant="outline" size="sm" onclick={reset}>{m.ced_lab_reset()}</Button>
	</div>
</fieldset>

<dl class="deliveries">
	{#each DELIVERIES as delivery (delivery)}
		<div>
			<dt>{DELIVERY_NAME[delivery]()}</dt>
			<dd>
				{#if delivery === 'static'}{m.ced_lab_delivery_static_note()}{:else if delivery === 'cached'}{m.ced_lab_delivery_cached_note()}{:else}{m.ced_lab_delivery_dynamic_note()}{/if}
			</dd>
		</div>
	{/each}
</dl>

<h3>{m.ced_lab_resources({ views })}</h3>
<p>{m.ced_lab_resources_intro()}</p>
<div class="scroll" aria-live="polite">
	<Table>
		<Header>
			<Row>
				<HeaderCell>{m.ced_lab_unit()}</HeaderCell>
				{#each results as result (result.delivery)}<HeaderCell class="num">{DELIVERY_NAME[result.delivery]()}</HeaderCell>{/each}
			</Row>
		</Header>
		<Body>
			{#each results[0].lines as line, i (line.unit)}
				<Row>
					<Cell>{UNIT_NAME[line.unit]()}</Cell>
					{#each results as result (result.delivery)}<Cell class="num">{quantity(result.lines[i].amount)}</Cell>{/each}
				</Row>
			{/each}
		</Body>
	</Table>
</div>
<p class="note">{m.ced_lab_zero_invocations()}</p>

<h3>{m.ced_lab_money()}</h3>
<p>
	{m.ced_lab_money_intro({
		provider: prices.provider,
		plan: prices.plan,
		region: prices.region,
		date: prices.checked,
		currency: prices.currency,
	})}
</p>
<div class="scroll">
	<Table>
		<Header>
			<Row>
				<HeaderCell>{m.ced_lab_unit()}</HeaderCell>
				{#each results as result (result.delivery)}<HeaderCell class="num">{DELIVERY_NAME[result.delivery]()}</HeaderCell>{/each}
			</Row>
		</Header>
		<Body>
			{#each results[0].lines as line, i (line.unit)}
				<Row>
					<Cell>{UNIT_NAME[line.unit]()}</Cell>
					{#each results as result (result.delivery)}<Cell class="num">{money(result.lines[i].cost)}</Cell>{/each}
				</Row>
			{/each}
			<Row>
				<Cell><strong>{m.ced_lab_total()}</strong></Cell>
				{#each results as result (result.delivery)}<Cell class="num"><strong>{money(result.total)}</strong></Cell>{/each}
			</Row>
			<Row>
				<Cell>{m.ced_lab_relative()}</Cell>
				{#each results as result (result.delivery)}
					<Cell class="num">
						{staticTotal && result.total !== null ? `× ${formatNumber(result.total / staticTotal, locale, { maximumFractionDigits: 1 })}` : '–'}
					</Cell>
				{/each}
			</Row>
		</Body>
	</Table>
</div>

<h3>{m.ced_lab_omitted()}</h3>
<ul class="plain">
	<li>{m.ced_lab_omitted_allowance()}</li>
	<li>{m.ced_lab_omitted_memory()}</li>
	<li>{m.ced_lab_omitted_other()}</li>
</ul>
<details>
	<summary>{m.ced_lab_assumptions()}</summary>
	<ul class="plain" lang="en">
		{#each prices.assumptions as assumption (assumption)}<li>{assumption}</li>{/each}
	</ul>
	<p class="meta">{m.ced_lab_sources()}</p>
	<ul class="plain">
		{#each prices.sources as source (source)}<li><a href={source} rel="external noopener">{source}</a></li>{/each}
	</ul>
</details>

<h3>{m.ced_lab_records()}</h3>
<ul class="plain">
	{#each records as record (record.id)}
		<li><a href={localizeHref(anatomyHref(record.id))} lang="en">{record.title}</a> <span class="meta" lang="en">{record.why}</span></li>
	{/each}
	{#if contractsHref}<li><a href={localizeHref(contractsHref)}>{m.ced_lab_contracts()}</a></li>{/if}
</ul>
<p class="note">{m.ced_lab_cli()} <code>scripts/cost/workload-cost.ts</code></p>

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

	.field label {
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

	.deliveries {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: var(--spacing-3);
		margin: 0 0 var(--spacing-4);
	}

	.deliveries dt {
		font-weight: 600;
	}

	.deliveries dd {
		margin: 0;
		color: var(--color-muted);
		font-size: var(--text-sm);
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

	.note,
	.meta {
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

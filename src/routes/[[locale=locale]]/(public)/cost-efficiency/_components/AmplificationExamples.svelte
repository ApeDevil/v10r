<script lang="ts">
/**
 * Amplification examples: one design that lets an ask grow beside one that bounds it, per example
 * (`#lib/ced/amplification.ts`), work per ask first, then a month of asks as resources and money by
 * the shared engine (`#lib/ced/workload-cost.ts`) and the one dated price list. Computed in the
 * browser: no request, no function, no model call. The growth classes are the canonical page's, the
 * records and contracts the registry's and the canonical page's, all read at build time; the
 * recommendation is chosen by rule (a defect class or not), never generated.
 */

import {
	AMPLIFICATION_EXAMPLES,
	type AmplificationExampleId,
	type AskWork,
	asksAMonth,
	boundedValues,
	orderedAddresses,
	walkOfDesign,
} from '#lib/ced/amplification.ts';
import {
	type PriceList,
	pricedTotal,
	resourcesOfWalk,
	type WorkloadCostLine,
	workloadCost,
} from '#lib/ced/workload-cost.ts';
import { Body, Button, Cell, Header, HeaderCell, Input, Row, Table } from '#lib/components/primitives/index.ts';
import { formatNumber } from '#lib/i18n/formatting.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import type { CedCopy } from '../page-copy.ts';

interface Props {
	locale: string;
	copy: Pick<CedCopy, 'lab' | 'amplification' | 'examples'>;
	prices: PriceList;
	/** Per example, what bounds it here: the principle's references and the contract that holds it, or null. */
	examples: {
		id: AmplificationExampleId;
		records: { id: string; title: string; why: string }[];
		contract: { declared: string; where: string; heldBy: string } | null;
	}[];
	/** The canonical page's growth classes, in its order. */
	growth: { growth: string; defect: boolean }[];
	/** The declared per-instance render budget, the scale-out example's starting point. */
	instanceLimit: number;
	/** What a translated page says above its English quotes; null on the English page. */
	referenceNote: string | null;
}

let { locale, copy, prices, examples, growth, instanceLimit, referenceNote }: Props = $props();

let selected = $state<AmplificationExampleId>('fan-out');
const example = $derived(
	AMPLIFICATION_EXAMPLES.find((candidate) => candidate.id === selected) ?? AMPLIFICATION_EXAMPLES[0],
);
const backing = $derived(examples.find((candidate) => candidate.id === selected));
const words = $derived(copy.examples[selected]);

/** What the reader typed, per example and input; bounded by `boundedValues` before it counts. */
const startValue = (key: string, value: number) => String(key === 'instanceLimit' ? instanceLimit : value);
let typed = $state<Record<string, Record<string, string>>>(
	Object.fromEntries(
		AMPLIFICATION_EXAMPLES.map((each) => [
			each.id,
			Object.fromEntries(each.inputs.map((input) => [input.key, startValue(input.key, input.value)])),
		]),
	),
);

const values = $derived(
	boundedValues(
		example,
		Object.fromEntries(
			Object.entries(typed[selected]).map(([key, text]) => [key, text === '' ? Number.NaN : Number(text)]),
		),
	),
);
const outcomes = $derived(example.outcomes(values));
const asks = $derived(asksAMonth(values));
const designs = $derived(
	outcomes.map((outcome) => {
		const lines = workloadCost(resourcesOfWalk(walkOfDesign(outcome.work, asks)), prices);
		return { ...outcome, lines, total: pricedTotal(lines), calls: outcome.work.calls * asks };
	}),
);
const defect = $derived(growth[outcomes[0].growth]?.defect ?? false);

/** Three significant digits for a fraction or a compact large number; a count under a million in full. */
const number = (value: number) =>
	value === 0
		? '0'
		: formatNumber(
				value,
				locale,
				value >= 1e6
					? { maximumSignificantDigits: 3, notation: 'compact' }
					: value < 1
						? { maximumSignificantDigits: 3 }
						: { maximumFractionDigits: 2 },
			);

const money = (value: number | null) =>
	value === null
		? copy.lab.noPrice
		: formatNumber(value, locale, {
				style: 'currency',
				currency: prices.currency,
				...(value >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 }),
			});

const PER_ASK: { key: keyof AskWork; label: string }[] = [
	{ key: 'invocations', label: 'unitInvocations' },
	{ key: 'cpuMs', label: 'cpuMs' },
	{ key: 'calls', label: 'calls' },
];
const label = (key: string): string =>
	(copy.amplification as Record<string, string>)[key] ?? (copy.lab as Record<string, string>)[key] ?? key;

const UNIT_LABEL: Record<WorkloadCostLine['unit'], keyof CedCopy['lab']> = {
	invocations: 'unitInvocations',
	activeCpuHours: 'unitCpu',
	cdnRequests: 'unitRequests',
	dataTransferGb: 'unitTransfer',
	originTransferGb: 'unitOrigin',
};
</script>

<div class="picker" role="group" aria-label={copy.amplification.example}>
	{#each AMPLIFICATION_EXAMPLES as each (each.id)}
		<Button
			variant={each.id === selected ? 'default' : 'outline'}
			size="sm"
			aria-pressed={each.id === selected}
			onclick={() => (selected = each.id)}
		>
			{copy.examples[each.id].title}
		</Button>
	{/each}
</div>

<h3>{words.title}</h3>
<p>{words.body}</p>

<fieldset class="inputs">
	<legend>{copy.lab.inputs}</legend>
	{#each example.inputs as input (`${selected}-${input.key}`)}
		<div class="field">
			<div class="field-head">
				<label for="amp-{input.key}">{label(input.key)}</label>
				<output for="amp-{input.key}">{number(values[input.key])}</output>
			</div>
			<Input
				id="amp-{input.key}"
				type="number"
				bind:value={typed[selected][input.key]}
				min={input.min}
				max={input.max}
				step={input.step}
			/>
		</div>
	{/each}
</fieldset>

<div class="scroll">
	<Table>
		<Header>
			<Row>
				<HeaderCell>{copy.amplification.perAsk}</HeaderCell>
				<HeaderCell class="num">{words.grow}</HeaderCell>
				<HeaderCell class="num">{words.bound}</HeaderCell>
			</Row>
		</Header>
		<Body>
			{#each PER_ASK as row (row.key)}
				<Row>
					<Cell>{label(row.label)}</Cell>
					{#each designs as design, i (i)}<Cell class="num">{number(design.work[row.key])}</Cell>{/each}
				</Row>
			{/each}
			<Row>
				<Cell>{copy.amplification.growth}</Cell>
				{#each designs as design, i (i)}<Cell class="num">{growth[design.growth]?.growth}</Cell>{/each}
			</Row>
			{#if selected === 'address-space'}
				<Row>
					<Cell>{copy.amplification.addresses}</Cell>
					<Cell class="num">{number(orderedAddresses(values.conditions, values.states))}</Cell>
					<Cell class="num">1</Cell>
				</Row>
			{/if}
		</Body>
	</Table>
</div>

<h3>{copy.amplification.month.replace('{asks}', number(asks))}</h3>
<div class="scroll">
	<Table>
		<Header>
			<Row>
				<HeaderCell>{copy.lab.unit}</HeaderCell>
				<HeaderCell class="num">{words.grow}</HeaderCell>
				<HeaderCell class="num">{words.bound}</HeaderCell>
			</Row>
		</Header>
		<Body>
			{#each designs[0].lines as line, i (line.unit)}
				<Row>
					<Cell>{copy.lab[UNIT_LABEL[line.unit]]}</Cell>
					{#each designs as design, d (d)}<Cell class="num">{number(design.lines[i].amount)}</Cell>{/each}
				</Row>
			{/each}
			<Row>
				<Cell>{copy.amplification.calls}</Cell>
				{#each designs as design, d (d)}<Cell class="num">{number(design.calls)}</Cell>{/each}
			</Row>
			<Row>
				<Cell><strong>{copy.lab.total}</strong></Cell>
				{#each designs as design, d (d)}<Cell class="num"><strong>{money(design.total)}</strong></Cell>{/each}
			</Row>
		</Body>
	</Table>
</div>
<p class="note">{copy.amplification.notForecast}</p>

<h3>{copy.amplification.advice}</h3>
{#if !defect}<p class="note">{copy.amplification.noDefect}</p>{/if}
<p>{words.advice}</p>
{#if referenceNote}<p class="note">{referenceNote}</p>{/if}
<ul class="plain">
	{#if backing?.contract}
		<li>
			{copy.amplification.heldBy}
			<span lang="en"><strong>{backing.contract.declared}</strong>: <code>{backing.contract.where}</code>; {backing.contract.heldBy}</span>
		</li>
	{:else}
		<li class="note">{copy.amplification.noGate}</li>
	{/if}
	{#each backing?.records ?? [] as record (record.id)}
		<li><a href={localizeHref(anatomyHref(record.id))} lang="en">{record.title}</a> <span class="note" lang="en">{record.why}</span></li>
	{/each}
</ul>

<style>
	p {
		margin: 0 0 var(--spacing-3);
	}

	.picker {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin: var(--spacing-3) 0;
	}

	.inputs {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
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

	code {
		overflow-wrap: anywhere;
	}
</style>

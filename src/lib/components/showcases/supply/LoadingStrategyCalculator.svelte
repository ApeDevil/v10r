<script lang="ts">
import FormField from '#lib/components/composites/form-field/FormField.svelte';
import Badge from '#lib/components/primitives/badge/Badge.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import Input from '#lib/components/primitives/input/Input.svelte';
import RadioGroup from '#lib/components/primitives/radio-group/RadioGroup.svelte';
import { Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/table/index.ts';
import ToggleGroup from '#lib/components/primitives/toggle-group/ToggleGroup.svelte';
import type { Locale } from '#lib/i18n/index.ts';
import { adviseAdoption, type StrategyEstimate, type SupplyStrategy } from '#lib/showcases/supply/supply-adoption.ts';
import { exampleNamed, SUPPLY_ADOPTION_EXAMPLES } from '#lib/showcases/supply/supply-adoption-examples.ts';
import {
	type ConditionNumber,
	draftConditions,
	draftGroup,
	GROUP_CHOICES,
	type GroupChoice,
	type GroupNumber,
	type InputProblem,
	readConditions,
	readGroup,
} from '#lib/showcases/supply/supply-adoption-form.ts';
import adoptionRules from '#lib/showcases/supply/supply-adoption-rules.json';
import {
	ADOPTION_LAYERS,
	adoptionPhrases,
	type SupplyAdoptionWords,
} from '#lib/showcases/supply/supply-adoption-words.ts';
import { fillPhrase } from '#lib/showcases/supply/supply-phrases.ts';

interface Props {
	words: SupplyAdoptionWords;
	locale: Locale;
}

let { words, locale }: Props = $props();

const MAIN_NUMBERS: GroupNumber[] = [
	'units',
	'codeKb',
	'sharedKb',
	'usageProbability',
	'repeatUses',
	'initializationMs',
	'hiddenWorkMsPerMinute',
];
const LINK_NUMBERS: ConditionNumber[] = [
	'firstUseBudgetMs',
	'returnVisitShare',
	'roundTripMs',
	'downloadKbps',
	'cpuSlowdown',
];
const TODAY: GroupChoice[] = ['codeToday', 'initializationToday', 'suspensionToday', 'memoryToday'];
const MORE_NUMBERS: GroupNumber[] = [
	'firstUseRoundTrips',
	'activationOverheadMs',
	'memoryMb',
	'dataKb',
	'dataRoundTrips',
];
const MORE_CHOICES: GroupChoice[] = [
	'dataToday',
	'sharedAtStartup',
	'mustWorkWhileHidden',
	'editsSurvive',
	'visibleBeforeCode',
	'failureCanRetry',
	'closeStopsWork',
	'offline',
];
const OUTCOME_COLORS = {
	'leave-unchanged': 'secondary',
	adopt: 'success',
	'measure-first': 'warning',
} as const;

const STRATEGIES = ['eager', 'lazy', 'adaptive', 'hybrid'] as const satisfies SupplyStrategy[];
const ESTIMATES = [
	'startupKb',
	'sessionKb',
	'startupWaitMs',
	'firstUseWaitMs',
	'rebuildMs',
	'sessionWaitMs',
	'hiddenWorkMsPerMinute',
] as const satisfies (keyof StrategyEstimate)[];
const OPENING_EXAMPLE = 'initialized-but-idle';

const phrases = $derived(adoptionPhrases(words, locale));
const answers = $derived<Record<string, string>>({ ...words.choices, ...words.answers });
const groupNames = $derived<Record<string, string>>(words.groups);
const listed = (names: readonly string[]) => names.map(phrases.measure).join('; ');

const id = $props.id();
const opening = exampleNamed(OPENING_EXAMPLE);
let exampleId = $state<string>(OPENING_EXAMPLE);
let shown = $state('0');
// svelte-ignore state_referenced_locally
let groups = $state(opening.groups.map((group) => draftGroup(group, locale)));
// svelte-ignore state_referenced_locally
let conditions = $state(draftConditions(opening.conditions, locale));

function load(next: string) {
	const example = exampleNamed(next);
	exampleId = example.id;
	shown = '0';
	groups = example.groups.map((group) => draftGroup(group, locale));
	conditions = draftConditions(example.conditions, locale);
}

const index = $derived(Math.min(Number(shown), groups.length - 1));
const draft = $derived(groups[index]);
const readings = $derived(groups.map((group) => readGroup(group, locale)));
const conditionsReading = $derived(readConditions(conditions, locale));
const result = $derived.by(() => {
	const read = readings.flatMap(({ value }) => (value ? [value] : []));
	return read.length === groups.length && conditionsReading.value
		? adviseAdoption(read, conditionsReading.value)
		: null;
});
const advised = $derived(result?.groups[index]);
const missing = $derived([...readings[index].missing, ...conditionsReading.missing].map((name) => words.inputs[name]));
const status = $derived(result ? phrases.overall(result.overall) : words.result.none);
</script>

{#snippet numbers(names: (GroupNumber | ConditionNumber)[], values: Record<string, string>, problems: Partial<Record<string, InputProblem>>)}
	{#each names as name (name)}
		{@const problem = problems[name]}
		<FormField id="{id}-{name}" label={words.inputs[name]} error={problem && words.problems[problem]}>
			{#snippet children({ fieldId, describedBy })}
				<Input
					id={fieldId}
					bind:value={values[name]}
					error={problem !== undefined}
					aria-describedby={describedBy}
					placeholder={words.form.notKnown}
					autocomplete="off"
				/>
			{/snippet}
		</FormField>
	{/each}
{/snippet}

{#snippet choices(names: GroupChoice[])}
	{#each names as name (name)}
		<div role="group" aria-labelledby="{id}-{name}">
			<span class="label" id="{id}-{name}">{words.inputs[name]}</span>
			<ToggleGroup
				bind:value={() => draft[name], (next) => next && (draft[name] = next)}
				items={GROUP_CHOICES[name].map((value) => ({ value, label: answers[value] }))}
			/>
		</div>
	{/each}
{/snippet}

<div class="calculator" data-loading-strategy-calculator>
	<div class="presets">
		<RadioGroup
			legend={words.form.examples}
			bind:value={() => exampleId, load}
			options={SUPPLY_ADOPTION_EXAMPLES.map(({ id: value }) => ({ value, label: words.examples[value] }))}
		/>
		<div><Button variant="outline" onclick={() => load(exampleId)}>{words.form.reset}</Button></div>
	</div>

	<p class="status" role="status" data-strategy-status>{status}</p>

	{#if groups.length > 1}
		<div role="group" aria-label={words.form.shown}>
			<ToggleGroup
				bind:value={() => shown, (next) => next && (shown = next)}
				items={groups.map(({ name }, position) => ({ value: String(position), label: groupNames[name] ?? name }))}
			/>
		</div>
	{/if}

	<div class="columns">
		<form aria-label={words.form.yours} onsubmit={(event) => event.preventDefault()}>
			<p class="note">{words.form.hint}</p>
			<fieldset>
				<legend>{words.form.tools}</legend>
				{@render numbers(MAIN_NUMBERS, draft, readings[index].problems)}
			</fieldset>
			<fieldset>
				<legend>{words.form.visit}</legend>
				{@render numbers(LINK_NUMBERS, conditions, conditionsReading.problems)}
			</fieldset>
			<fieldset>
				<legend>{words.form.today}</legend>
				{@render choices(TODAY)}
			</fieldset>
			<details>
				<summary>{words.form.more}</summary>
				<fieldset>
					<legend class="sr-only">{words.form.more}</legend>
					{@render numbers(MORE_NUMBERS, draft, readings[index].problems)}
					{@render numbers(['memoryBudgetMb'], conditions, conditionsReading.problems)}
					{@render choices(MORE_CHOICES)}
					<FormField id="{id}-regressions" label={words.form.regressions}>
						{#snippet children({ fieldId })}
							<Input id={fieldId} bind:value={draft.regressions} placeholder={words.form.nothing} autocomplete="off" />
						{/snippet}
					</FormField>
				</fieldset>
			</details>
		</form>

		{#if result && advised}
			<div class="answers">
				{#each ADOPTION_LAYERS as { id: layer, decisions } (layer)}
					<section aria-labelledby="{id}-{layer}" data-layer={layer}>
						<h3 id="{id}-{layer}">{words.layers[layer].name}</h3>
						<p class="note">{words.layers[layer].question}</p>
						{#each decisions as decision (decision)}
							{@const advice = advised.advice[decision]}
							{@const part = phrases.part(decision)}
							<div data-decision={decision} data-outcome={advice.outcome} data-rule={advice.rule}>
								<p>
									<Badge variant={OUTCOME_COLORS[advice.outcome]}>{words.outcomes[advice.outcome]}</Badge>
									<strong>{part ? `${part}: ` : ''}{words.choices[advice.choice]}</strong>
								</p>
								<p>{words.reasons[advice.rule]}</p>
								{#if decision === 'code'}
									<p class="note">
										{fillPhrase(words.result.waits, {
											ratio: phrases.span(advised.waitRatio),
											startup: phrases.exact(adoptionRules.limits.startupWinsUpTo.value),
											demand: phrases.exact(adoptionRules.limits.onDemandWinsFrom.value),
											penalty: phrases.span(advised.firstUsePenaltyMs, words.spans.ms),
										})}
									</p>
								{/if}
								{#if advice.fixFirst.length}<p>{fillPhrase(words.result.fixFirst, { list: listed(advice.fixFirst) })}</p>{/if}
								{#if advice.measure.length}<p>{fillPhrase(words.result.measureNext, { list: listed(advice.measure) })}</p>{/if}
								{#if advice.obligations.length}<p>{fillPhrase(words.result.thenBuild, { list: phrases.obligations(advice).join('; ') })}</p>{/if}
								<p class="note">{fillPhrase(words.result.basis, { list: phrases.basis(adoptionRules.rules[advice.rule]) })}</p>
							</div>
						{/each}
					</section>
				{/each}
			</div>
		{/if}
	</div>

	{#if result}
		<section aria-labelledby="{id}-strategies">
			<h3 id="{id}-strategies">{words.result.strategies}</h3>
			<p class="note">
				{groups.length > 1 ? words.result.allGroups : words.result.oneGroup}
				{words.result.rebuilding}
			</p>
			<Table>
				<Header>
					<Row hoverable={false}>
						<HeaderCell>{words.result.strategy}</HeaderCell>
						{#each ESTIMATES as key (key)}<HeaderCell>{words.estimates[key]}</HeaderCell>{/each}
					</Row>
				</Header>
				<Body>
					{#each STRATEGIES as strategy (strategy)}
						{@const estimate = result.strategies[strategy]}
						<Row hoverable={false} data-strategy={strategy}>
							<Cell><strong>{words.strategies[strategy].name}</strong><br />{words.strategies[strategy].does}</Cell>
							{#each ESTIMATES as key (key)}
								<Cell>{estimate ? phrases.span(estimate[key]) : words.spans.unknown}</Cell>
							{/each}
						</Row>
					{/each}
				</Body>
			</Table>
		</section>

		<section aria-labelledby="{id}-trust">
			<h3 id="{id}-trust">{words.result.trust}</h3>
			{#if result.outsideEvidence.length}
				<p data-outside-evidence>{fillPhrase(words.result.outside, { list: listed(result.outsideEvidence) })}</p>
			{/if}
			{#if missing.length}
				<p data-missing>{fillPhrase(words.result.missing, { list: missing.join('; ') })}</p>
			{/if}
			<p>{words.result.sources}</p>
			<p>{fillPhrase(words.result.nobody, { list: phrases.unknown.join('; ') })}</p>
			<details>
				<summary>{words.result.limits}</summary>
				<ul>
					{#each phrases.limits() as limit (limit)}
						<li>{limit}</li>
					{/each}
				</ul>
			</details>
		</section>
	{/if}
</div>

<style>
	.calculator,
	.answers,
	.presets,
	section,
	fieldset,
	form {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		min-width: 0;
	}

	section {
		gap: var(--spacing-3);
	}

	.columns {
		display: grid;
		gap: var(--spacing-6);
	}

	@media (min-width: 64rem) {
		.columns {
			grid-template-columns: 20rem minmax(0, 1fr);
		}
	}

	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
	}

	legend,
	summary,
	h3 {
		font-weight: 600;
	}

	legend {
		margin-bottom: var(--spacing-3);
	}

	summary {
		cursor: pointer;
		padding-block: var(--spacing-3);
	}

	h3,
	p {
		margin: 0;
	}

	p,
	ul {
		max-width: 70ch;
	}

	ul {
		margin: 0;
		padding-left: var(--spacing-5);
		list-style: disc;
	}

	.label {
		display: block;
		margin-bottom: var(--spacing-2);
		font-size: var(--text-fluid-sm);
	}

	form :global(.toggle-group-item) {
		height: auto;
		min-height: 2.5rem;
		padding-block: var(--spacing-1);
	}

	.status {
		padding: var(--spacing-3) var(--spacing-4);
		border-left: 3px solid var(--color-primary);
		background: var(--color-subtle);
		font-weight: 600;
	}

	.note {
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
	}

	[data-decision] {
		display: grid;
		gap: var(--spacing-1);
	}
</style>

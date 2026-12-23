<script lang="ts">
import FormField from '#lib/components/composites/form-field/FormField.svelte';
import Badge from '#lib/components/primitives/badge/Badge.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import Input from '#lib/components/primitives/input/Input.svelte';
import RadioGroup from '#lib/components/primitives/radio-group/RadioGroup.svelte';
import { Body, Cell, Header, HeaderCell, Row, Table } from '#lib/components/primitives/table/index.ts';
import ToggleGroup from '#lib/components/primitives/toggle-group/ToggleGroup.svelte';
import { adviseAdoption, type SupplyStrategy } from '#lib/showcases/supply/supply-adoption.ts';
import { SUPPLY_ADOPTION_CASES } from '#lib/showcases/supply/supply-adoption-cases.ts';
import {
	type ConditionNumber,
	draftConditions,
	draftGroup,
	GROUP_CHOICES,
	type GroupChoice,
	type GroupNumber,
	readConditions,
	readGroup,
} from '#lib/showcases/supply/supply-adoption-form.ts';
import adoptionRules from '#lib/showcases/supply/supply-adoption-rules.json';
import {
	ANSWER_WORDS,
	CHOICE_WORDS,
	ESTIMATE_COLUMNS,
	INPUT_WORDS,
	LAYERS,
	measureWords,
	OUTCOME_WORDS,
	overallWords,
	PROBLEM_WORDS,
	RULE_WORDS,
	STRATEGY_WORDS,
	spanWords,
} from '#lib/showcases/supply/supply-adoption-words.ts';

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

const PRESETS = [
	'initialized-but-idle',
	'small-frequent',
	'heavy-rare',
	'mixed-portfolio',
	'near-tie',
	'edits-would-be-lost',
	'nothing-known',
	'desk-playground',
];
const presets = SUPPLY_ADOPTION_CASES.filter(({ id }) => PRESETS.includes(id));
const presetNamed = (id: string) => presets.find((preset) => preset.id === id) ?? presets[0];

const id = $props.id();
let presetId = $state('initialized-but-idle');
let shown = $state('0');
let groups = $state(presetNamed('initialized-but-idle').groups.map(draftGroup));
let conditions = $state(draftConditions(presetNamed('initialized-but-idle').conditions));

function load(next: string) {
	const preset = presetNamed(next);
	presetId = preset.id;
	shown = '0';
	groups = preset.groups.map(draftGroup);
	conditions = draftConditions(preset.conditions);
}

const index = $derived(Math.min(Number(shown), groups.length - 1));
const draft = $derived(groups[index]);
const readings = $derived(groups.map(readGroup));
const conditionsReading = $derived(readConditions(conditions));
const result = $derived.by(() => {
	const read = readings.flatMap(({ value }) => (value ? [value] : []));
	return read.length === groups.length && conditionsReading.value
		? adviseAdoption(read, conditionsReading.value)
		: null;
});
const advised = $derived(result?.groups[index]);
const missing = $derived([...readings[index].missing, ...conditionsReading.missing].map((name) => INPUT_WORDS[name]));
const status = $derived(result ? overallWords(result.overall) : 'No answer: correct the marked inputs first.');
const limits = Object.entries(adoptionRules.limits);
</script>

{#snippet numbers(names: string[], values: Record<string, string>, problems: Partial<Record<string, keyof typeof PROBLEM_WORDS>>)}
	{#each names as name (name)}
		{@const problem = problems[name]}
		<FormField id="{id}-{name}" label={INPUT_WORDS[name as GroupNumber]} error={problem && PROBLEM_WORDS[problem]}>
			{#snippet children({ fieldId, describedBy })}
				<Input
					id={fieldId}
					bind:value={values[name]}
					error={problem !== undefined}
					aria-describedby={describedBy}
					placeholder="not known"
					autocomplete="off"
				/>
			{/snippet}
		</FormField>
	{/each}
{/snippet}

{#snippet choices(names: GroupChoice[])}
	{#each names as name (name)}
		<div role="group" aria-labelledby="{id}-{name}">
			<span class="label" id="{id}-{name}">{INPUT_WORDS[name]}</span>
			<ToggleGroup
				bind:value={() => draft[name], (next) => next && (draft[name] = next)}
				items={GROUP_CHOICES[name].map((value) => ({ value, label: ANSWER_WORDS[value] }))}
			/>
		</div>
	{/each}
{/snippet}

<div class="calculator" lang="en" data-loading-strategy-calculator>
	<div class="presets">
		<RadioGroup
			legend="Start from an example"
			bind:value={() => presetId, load}
			options={presets.map(({ id: value, title: label }) => ({ value, label }))}
		/>
		<div><Button variant="outline" onclick={() => load(presetId)}>Reset the inputs</Button></div>
	</div>

	<p class="status" role="status" data-strategy-status>{status}</p>

	{#if groups.length > 1}
		<div role="group" aria-label="Tools shown">
			<ToggleGroup
				bind:value={() => shown, (next) => next && (shown = next)}
				items={groups.map(({ name }, position) => ({ value: String(position), label: name }))}
			/>
		</div>
	{/if}

	<div class="columns">
		<form aria-label="Your tools" onsubmit={(event) => event.preventDefault()}>
			<p class="note">Leave a field empty if you do not know it. A range such as 4-7 works too.</p>
			<fieldset>
				<legend>The tools</legend>
				{@render numbers(MAIN_NUMBERS, draft, readings[index].problems)}
			</fieldset>
			<fieldset>
				<legend>The visit</legend>
				{@render numbers(LINK_NUMBERS, conditions, conditionsReading.problems)}
			</fieldset>
			<fieldset>
				<legend>What happens today</legend>
				{@render choices(TODAY)}
			</fieldset>
			<details>
				<summary>More inputs</summary>
				<fieldset>
					<legend class="sr-only">More inputs</legend>
					{@render numbers(MORE_NUMBERS, draft, readings[index].problems)}
					{@render numbers(['memoryBudgetMb'], conditions, conditionsReading.problems)}
					{@render choices(MORE_CHOICES)}
					<FormField id="{id}-regressions" label="What got worse in your own measurement">
						{#snippet children({ fieldId })}
							<Input id={fieldId} bind:value={draft.regressions} placeholder="nothing" autocomplete="off" />
						{/snippet}
					</FormField>
				</fieldset>
			</details>
		</form>

		{#if result && advised}
			<div class="answers">
				{#each LAYERS as { name, question, decisions } (name)}
					<section aria-labelledby="{id}-{name}" data-layer={name}>
						<h3 id="{id}-{name}">{name}</h3>
						<p class="note">{question}</p>
						{#each decisions as { decision, part } (decision)}
							{@const advice = advised.advice[decision]}
							{@const rule = adoptionRules.rules[advice.rule]}
							<div data-decision={decision} data-outcome={advice.outcome} data-rule={advice.rule}>
								<p>
									<Badge variant={OUTCOME_COLORS[advice.outcome]}>{OUTCOME_WORDS[advice.outcome]}</Badge>
									<strong>{part ? `${part}: ` : ''}{CHOICE_WORDS[advice.choice]}</strong>
								</p>
								<p>{RULE_WORDS[advice.rule]}</p>
								{#if decision === 'code'}
									<p class="note">
										Startup wait saved / first-use wait added: {spanWords(advised.waitRatio)} (estimate). Up to
										{adoptionRules.limits.startupWinsUpTo.value} favours startup, from
										{adoptionRules.limits.onDemandWinsFrom.value} on demand. One first use waits about
										{spanWords(advised.firstUsePenaltyMs, 'ms')}.
									</p>
								{/if}
								{#if advice.fixFirst.length}<p>Fix first: {advice.fixFirst.map(measureWords).join('; ')}.</p>{/if}
								{#if advice.measure.length}<p>Measure next: {advice.measure.map(measureWords).join('; ')}.</p>{/if}
								{#if advice.obligations.length}<p>Then build and test: {advice.obligations.join('; ')}.</p>{/if}
								<p class="note">Basis: {[rule.basis, ...rule.evidence].join(' · ')}</p>
							</div>
						{/each}
					</section>
				{/each}
			</div>
		{/if}
	</div>

	{#if result}
		<section aria-labelledby="{id}-strategies">
			<h3 id="{id}-strategies">Four strategies, estimated</h3>
			<p class="note">
				Calculated from your inputs, not measured. A first visit{groups.length > 1 ? ' with all tools together' : ''},
				without the page itself, data requests or building a tool at first use. Stopping hidden work does not have
				to discard the tool: rebuilding costs nothing if it stays open, and up to the higher figure if not.
			</p>
			<Table>
				<Header>
					<Row hoverable={false}>
						<HeaderCell>Strategy</HeaderCell>
						{#each ESTIMATE_COLUMNS as { key, name, unit } (key)}<HeaderCell>{name} ({unit})</HeaderCell>{/each}
					</Row>
				</Header>
				<Body>
					{#each Object.entries(STRATEGY_WORDS) as [strategy, { name, does }] (strategy)}
						{@const estimate = result.strategies[strategy as SupplyStrategy]}
						<Row hoverable={false} data-strategy={strategy}>
							<Cell><strong>{name}</strong><br />{does}</Cell>
							{#each ESTIMATE_COLUMNS as { key } (key)}
								<Cell>{estimate ? spanWords(estimate[key]) : 'unknown'}</Cell>
							{/each}
						</Row>
					{/each}
				</Body>
			</Table>
		</section>

		<section aria-labelledby="{id}-trust">
			<h3 id="{id}-trust">How far to trust this</h3>
			{#if result.outsideEvidence.length}
				<p data-outside-evidence>Outside the measured range: {result.outsideEvidence.map(measureWords).join('; ')}.</p>
			{/if}
			{#if missing.length}
				<p data-missing>Not known, so every possible value was considered: {missing.join('; ')}.</p>
			{/if}
			<p>
				“Synthetic” results come from generated features, “desk” results from the Desk above, and “protocol” limits
				were fixed before measuring. Codes such as G1 or M4 are its criteria. “Change” means build and test it, not
				ship it. Tools in a group count as used independently.
			</p>
			<p>Nobody measured: {adoptionRules.unknown.join('; ')}.</p>
			<details>
				<summary>Limits the rules use</summary>
				<ul>
					{#each limits as [name, limit] (name)}
						<li>
							{Array.isArray(limit.value) ? limit.value.join(' to ') : limit.value}
							{limit.unit} ({limit.basis}). {limit.evidence}. Applies to: {limit.range}.
						</li>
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

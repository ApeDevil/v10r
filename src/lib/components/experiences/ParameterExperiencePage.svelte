<script lang="ts" generics="R">
/**
 * The website exposure of a parameter experience (E1–E5): the picture or result the experience
 * draws, its fields as a form, and the ways to continue elsewhere — all driven by the contract,
 * so the page applies exactly the validation and actions an agent gets.
 *
 * The page's state lives here once loaded: a change is applied with the contract's `set` action
 * and written to the address in place (a shallow navigation — no load, no server round trip),
 * so the address in the bar is always the state on screen and can be handed off as it is.
 * The address the page was opened at may have been wrong in places: what could not be used is
 * listed, and the page shows the state it fell back to.
 */
import type { Snippet } from 'svelte';
import { Alert } from '#lib/components/composites/index.ts';
import { addressOf, assistantHandoffLinks, handoffPrompt, stateQuery } from '#lib/experiences/experience-address.ts';
import type { ExperienceIssue } from '#lib/experiences/experience-contract.ts';
import { parameterStructuredData } from '#lib/experiences/experience-structured-data.ts';
import { DEFAULT_ROUND, type ExperimentSetting, ROUND_CONFIGURATIONS } from '#lib/experiences/experiment-rounds.ts';
import type { ParameterExperience, ParameterState } from '#lib/experiences/parameter-experience.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import ExperienceExposure from './ExperienceExposure.svelte';
import ParameterFields from './ParameterFields.svelte';

interface Props {
	experience: ParameterExperience<R>;
	/** The state the address named (or fell back to). */
	initial: ParameterState;
	/** What the address named that could not be used. */
	addressIssues: readonly ExperienceIssue[];
	/** The experience's picture for a state, when it has one. */
	picture?: Snippet<[ParameterState]>;
	/** The result for a state, when there is one to show. */
	result: Snippet<[R]>;
	/** Whether a standalone picture exists at `/api/experiences/<id>/picture.svg`. */
	hasPicture?: boolean;
	/** Expose the form as a declarative WebMCP tool instead of imperative site tools. */
	declarative?: boolean;
	/** What the page found out about its environment (E5's rendering path), for site-tool answers. */
	runtime?: () => Record<string, unknown>;
}

let {
	experience,
	initial,
	addressIssues,
	picture,
	result,
	hasPicture = false,
	declarative = false,
	runtime,
}: Props = $props();

/** Set once the page listens to edits: a test (or a person on a slow device) can tell. */
let hydrated = $state(false);
$effect(() => {
	hydrated = true;
});

// svelte-ignore state_referenced_locally
let current = $state<ParameterState>(initial);
let issues = $state<readonly ExperienceIssue[]>([]);

const snapshot = $derived(experience.snapshot(current));
const origin = $derived(page.url.origin);
const address = $derived(addressOf(experience, current, origin));
const query = $derived(stateQuery(experience, current));
const stateHref = $derived(`/api/experiences/${experience.id}/state${query}`);
const pictureHref = $derived(hasPicture ? `/api/experiences/${experience.id}/picture.svg${query}` : undefined);
const structuredData = $derived(
	parameterStructuredData(
		experience as ParameterExperience<unknown>,
		snapshot,
		address,
		origin,
		pictureHref ? `${origin}${pictureHref}` : undefined,
	),
);
const prompt = $derived(handoffPrompt(experience, address));
const assistants = $derived(assistantHandoffLinks(prompt));

const experiment = $derived(
	(page.data as { experiment?: ExperimentSetting }).experiment ?? {
		round: DEFAULT_ROUND,
		pinned: false,
		surface: true,
	},
);
const configuration = $derived(ROUND_CONFIGURATIONS[experiment.round]);
/** Declarative and imperative WebMCP are tested apart: a page offers one or the other. */
const declarativeTool = $derived(
	declarative && configuration.siteTools
		? { name: `${experience.id.replace(/-/g, '_')}_form`, description: `${experience.title}: ${experience.summary}` }
		: undefined,
);

async function show(next: ParameterState) {
	current = next;
	issues = [];
	await goto(localizeHref(experience.snapshot(next).path), { shallow: true, replace: true });
}

function onfield(name: string, raw: string | boolean) {
	const set = experience.actions.find((action) => action.name === 'set');
	if (!set) return;
	const outcome = set.apply(current, { [name]: raw });
	if (outcome.ok) void show(outcome.state);
	else issues = outcome.issues ?? [{ field: name, message: outcome.message }];
}

function onsubmit() {
	const submit = experience.actions.find((action) => action.name === 'submit');
	if (!submit) return { snapshot, description: experience.describe(snapshot) };
	const outcome = submit.apply(current, {});
	if (!outcome.ok) {
		issues = outcome.issues ?? [{ field: '', message: outcome.message }];
		return { refusal: outcome.refusal, message: outcome.message, issues };
	}
	void show(outcome.state);
	const shown = experience.snapshot(outcome.state);
	return { snapshot: shown, description: experience.describe(shown) };
}

const mcpCall = $derived(JSON.stringify({ name: 'open_experience', arguments: { address } }, null, 2));
</script>

<ExperienceExposure
	contract={experience}
	shown={current}
	go={show}
	{structuredData}
	{stateHref}
	imperative={declarativeTool === undefined}
	{...(runtime ? { runtime } : {})}
/>

<div
	class="parameter-experience"
	data-testid="parameter-experience"
	data-experience={experience.id}
	data-hydrated={hydrated ? 'true' : 'false'}
>
	{#if addressIssues.length > 0}
		<Alert variant="warning" title={m.showcase_experiences_address_issues_title()}>
			<ul class="address-issues" data-testid="address-issues">
				{#each addressIssues as issue (issue.field + issue.message)}
					<li>{issue.message}</li>
				{/each}
			</ul>
		</Alert>
	{/if}

	<div class="stage" class:with-picture={picture !== undefined}>
		{#if picture}
			<div class="picture">{@render picture(current)}</div>
		{/if}
		<section class="outcome" aria-live="polite" aria-labelledby={`${experience.id}-result`} data-testid="experience-result">
			<h2 id={`${experience.id}-result`}>{m.showcase_experiences_result_title()}</h2>
			{#if snapshot.result !== undefined}
				{@render result(snapshot.result)}
			{:else if snapshot.submitted === false}
				<p class="muted">{m.showcase_experiences_not_submitted()}</p>
			{/if}
			{#if snapshot.caveat}
				<p class="caveat">{snapshot.caveat}</p>
			{/if}
		</section>
	</div>

	{#if experience.fields.length > 0}
		<section aria-labelledby={`${experience.id}-fields`}>
			<h2 id={`${experience.id}-fields`}>{m.showcase_experiences_fields_title()}</h2>
			<ParameterFields
				action={localizeHref(experience.addressing.path)}
				fields={experience.fields}
				values={current}
				{issues}
				submittable={experience.submittable}
				{onfield}
				{onsubmit}
				{declarativeTool}
				idPrefix={experience.id}
			/>
		</section>
	{/if}

	<section class="handoff" aria-labelledby={`${experience.id}-handoff`} data-testid="experience-handoff">
		<h2 id={`${experience.id}-handoff`}>{m.showcase_experiences_handoff_title()}</h2>
		<p class="muted">{m.showcase_experiences_handoff_body()}</p>
		<p class="address">
			<span class="label">{m.showcase_experiences_handoff_address()}</span>
			<a href={address} data-testid="handoff-address">{address}</a>
		</p>
		<p class="row">
			<a href={stateHref}>{m.showcase_experiences_handoff_state()}</a>
			{#if pictureHref}<a href={pictureHref}>{m.showcase_experiences_handoff_picture()}</a>{/if}
			<a href={assistants.chatgpt} rel="noopener" target="_blank">{m.showcase_experiences_handoff_chatgpt()}</a>
			<a href={assistants.claude} rel="noopener" target="_blank">{m.showcase_experiences_handoff_claude()}</a>
		</p>
		<p class="muted small">{m.showcase_experiences_handoff_assistants_note()}</p>
		{#if configuration.handoffNamesMcp}
			<span class="label">{m.showcase_experiences_handoff_mcp()}</span>
			<pre class="call" data-testid="handoff-mcp"><code>{mcpCall}</code></pre>
		{/if}
	</section>
</div>

<style>
	.parameter-experience {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-6);
	}

	h2 {
		font-size: var(--text-fluid-lg);
		color: var(--color-heading);
		margin-bottom: var(--spacing-3);
	}

	.stage {
		display: grid;
		gap: var(--spacing-5);
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
	}

	@media (min-width: 900px) {
		.stage.with-picture {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}
	}

	.picture {
		display: flex;
		justify-content: center;
	}

	.outcome {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.muted {
		color: var(--color-muted);
		max-width: 70ch;
	}

	.small {
		font-size: var(--text-fluid-sm);
	}

	.caveat {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		font-style: italic;
	}

	.address-issues {
		margin: 0;
		padding-left: 1.25rem;
	}

	.handoff {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.handoff a {
		overflow-wrap: anywhere;
	}

	.label {
		display: block;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-4);
	}

	.call {
		overflow-x: auto;
		padding: var(--spacing-3);
		border-radius: var(--radius-md);
		background: var(--color-subtle);
		font-size: var(--text-fluid-sm);
	}
</style>

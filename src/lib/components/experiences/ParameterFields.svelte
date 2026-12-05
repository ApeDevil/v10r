<script lang="ts">
/**
 * The fields of a parameter experience as an ordinary HTML form: `method="get"` onto the
 * experience's own path, so without JavaScript it still works (the address is the state), and
 * with it every change is applied in place through the experience's `set` action — the same
 * validation the MCP server and the site tools use.
 *
 * `declarativeTool` turns the form into a declarative WebMCP tool (`toolname`,
 * `tooldescription`, `toolparamdescription`): the browser derives the tool's input schema from
 * the native controls, which is why a choice is a native `<select>` here — a custom listbox has
 * no options the browser can read. A submit the agent made is answered through
 * `SubmitEvent.respondWith` with the experience's own snapshot.
 */
import { FormField } from '#lib/components/composites/index.ts';
import { Button, Checkbox, Input } from '#lib/components/primitives/index.ts';
import type { ExperienceIssue } from '#lib/experiences/experience-contract.ts';
import { type ParameterField, type ParameterState, SUBMITTED_PARAM } from '#lib/experiences/parameter-experience.ts';
import * as m from '#lib/paraglide/messages.js';

interface Props {
	/** The form's target: the experience's website path. */
	action: string;
	fields: readonly ParameterField[];
	values: ParameterState;
	/** Issues per field, shown under it. */
	issues: readonly ExperienceIssue[];
	/** A form with a submit step (E2); otherwise the button only matters without JavaScript. */
	submittable: boolean;
	/** One value changed by a person. */
	onfield: (name: string, raw: string | boolean) => void;
	/** The form submitted; returns what the agent (if one submitted it) is told. */
	onsubmit: () => unknown;
	/** Expose the form as a declarative WebMCP tool. */
	declarativeTool?: { name: string; description: string };
	/** Prefix for element ids, unique on the page. */
	idPrefix: string;
}

let { action, fields, values, issues, submittable, onfield, onsubmit, declarativeTool, idPrefix }: Props = $props();

const issueOf = (name: string) => issues.find((issue) => issue.field === name)?.message;
const formIssues = $derived(issues.filter((issue) => !fields.some((field) => field.name === issue.field)));

interface AgentSubmitEvent extends SubmitEvent {
	agentInvoked?: boolean;
	respondWith?: (result: Promise<unknown>) => void;
}

function submit(event: AgentSubmitEvent) {
	event.preventDefault();
	const answer = onsubmit();
	if (event.agentInvoked && typeof event.respondWith === 'function') event.respondWith(Promise.resolve(answer));
}

const toolAttributes = $derived(
	declarativeTool ? { toolname: declarativeTool.name, tooldescription: declarativeTool.description } : {},
);
const paramDescription = (field: ParameterField) =>
	declarativeTool ? { toolparamdescription: field.description } : {};
</script>

<form method="get" {action} class="parameter-fields" onsubmit={submit} {...toolAttributes} data-testid="parameter-fields" novalidate>
	{#each fields as field (field.name)}
		{@const id = `${idPrefix}-${field.name}`}
		{#if field.kind === 'switch'}
			<div class="switch-field">
				<Checkbox
					name={field.name}
					value="1"
					label={field.label}
					checked={values[field.name] === true}
					onchange={(event) => onfield(field.name, event.currentTarget.checked)}
					{...paramDescription(field)}
				/>
				<input type="hidden" name={field.name} value="0" />
				{#if issueOf(field.name)}<p class="issue" role="alert">{issueOf(field.name)}</p>{/if}
			</div>
		{:else}
			<FormField
				{id}
				label={field.kind === 'number' && field.unit ? `${field.label} (${field.unit})` : field.label}
				description={field.description}
				error={issueOf(field.name)}
			>
				{#snippet children({ fieldId, describedBy })}
					{#if field.kind === 'choice'}
						<select
							id={fieldId}
							name={field.name}
							class="native-select"
							aria-describedby={describedBy}
							value={String(values[field.name])}
							onchange={(event) => onfield(field.name, event.currentTarget.value)}
							{...paramDescription(field)}
						>
							{#each field.options as option (option.value)}
								<option value={option.value}>{option.label}</option>
							{/each}
						</select>
					{:else if field.kind === 'number'}
						<Input
							id={fieldId}
							name={field.name}
							type="number"
							inputmode="decimal"
							min={field.min}
							max={field.max}
							step={field.step}
							value={String(values[field.name])}
							aria-describedby={describedBy}
							error={issueOf(field.name) !== undefined}
							onchange={(event) => onfield(field.name, event.currentTarget.value)}
							{...paramDescription(field)}
						/>
					{:else}
						<Input
							id={fieldId}
							name={field.name}
							type="text"
							maxlength={field.maxLength}
							autocomplete="off"
							value={String(values[field.name])}
							aria-describedby={describedBy}
							error={issueOf(field.name) !== undefined}
							onchange={(event) => onfield(field.name, event.currentTarget.value)}
							{...paramDescription(field)}
						/>
					{/if}
				{/snippet}
			</FormField>
		{/if}
	{/each}
	{#each formIssues as issue (issue.message)}
		<p class="issue" role="alert">{issue.message}</p>
	{/each}
	{#if submittable}
		<input type="hidden" name={SUBMITTED_PARAM} value="1" />
	{/if}
	<div class="actions">
		<Button type="submit" variant={submittable ? 'primary' : 'secondary'} size="sm">
			{submittable ? m.showcase_experiences_submit() : m.showcase_experiences_apply()}
		</Button>
	</div>
</form>

<style>
	.parameter-fields {
		display: grid;
		gap: var(--spacing-4);
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		align-items: start;
	}

	.switch-field {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		padding-top: var(--spacing-6);
	}

	.native-select {
		width: 100%;
		height: 2.75rem;
		padding: 0 var(--spacing-3);
		border: none;
		border-bottom: 1px solid var(--color-input-border);
		border-radius: var(--radius-sm) var(--radius-sm) 0 0;
		background-color: var(--color-input);
		color: var(--color-fg);
		font-size: var(--text-fluid-base);
	}

	.native-select:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.issue {
		font-size: var(--text-fluid-xs);
		color: var(--color-error);
	}

	.actions {
		grid-column: 1 / -1;
	}
</style>

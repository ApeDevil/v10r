<script lang="ts">
import { tick } from 'svelte';
import { superForm } from 'sveltekit-superforms';
import { valibotClient } from 'sveltekit-superforms/adapters';
import { Alert, Card, FormField } from '#lib/components/composites/index.ts';
import { Cluster, Stack } from '#lib/components/layout/index.ts';
import { Badge, Button, Checkbox, Input, Progress, Select, Spinner } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	wizardSchema,
	wizardStep1Schema,
	wizardStep2Schema,
	wizardStep3Schema,
} from '#lib/schemas/showcase/patterns.ts';
import type { PageProps } from './$types';

let { data }: PageProps = $props();

// svelte-ignore state_referenced_locally
const {
	form,
	errors,
	enhance,
	submitting,
	delayed,
	validateForm,
	message: formMessage,
} = superForm(data.form, {
	validators: valibotClient(wizardSchema),
	onUpdated({ form: submitted }) {
		step =
			1 +
			Math.max(
				0,
				stepFields.findIndex((fields) => fields.some((field) => submitted.errors[field])),
			);
	},
});

type Field = keyof typeof data.form.data;
const stepFields = [wizardStep1Schema, wizardStep2Schema, wizardStep3Schema].map(
	(schema) => Object.keys(schema.entries) as Field[],
);
const totalSteps = stepFields.length;
let step = $state(1);
let formEl: HTMLFormElement;

const planOptions = [
	{ value: 'free', label: 'Free' },
	{ value: 'pro', label: 'Pro ($9/mo)' },
	{ value: 'enterprise', label: 'Enterprise ($49/mo)' },
];

const stateOptions = [
	{ value: 'CA', label: 'California' },
	{ value: 'NY', label: 'New York' },
	{ value: 'TX', label: 'Texas' },
	{ value: 'FL', label: 'Florida' },
	{ value: 'IL', label: 'Illinois' },
];

async function nextStep() {
	const { errors: found } = await validateForm();
	const stepErrors = Object.fromEntries(
		stepFields[step - 1].flatMap((field) => (found[field] ? [[field, found[field]]] : [])),
	);
	errors.set(stepErrors);
	const blocked = Object.keys(stepErrors).length > 0;
	if (!blocked) step++;
	await focusField(blocked ? '[aria-invalid="true"]' : 'input:not([type=hidden]), button');
}

function prevStep() {
	step--;
	return focusField('input:not([type=hidden]), button');
}

async function focusField(selector: string) {
	await tick();
	formEl.querySelector<HTMLElement>(selector)?.focus();
}
</script>
<Stack gap="6">
	<Card>
		{#snippet header()}
			<Cluster justify="between">
				<div>
					<h2 class="text-fluid-lg font-semibold">{m.showcase_forms_wizard_heading()}</h2>
					<p class="text-fluid-sm text-muted">Per-step validation, progress indicator, combined final submit.</p>
				</div>
				<Badge variant="outline">{m.showcase_forms_wizard_step({ step, total: totalSteps })}</Badge>
			</Cluster>
		{/snippet}

		<Progress value={step} max={totalSteps} size="sm" class="mb-4" />

		{#if $formMessage}
			<Alert variant="success" title={m.showcase_forms_success()}>
				{#snippet children()}
					<p>{$formMessage}</p>
				{/snippet}
			</Alert>
		{/if}

		<form method="POST" use:enhance bind:this={formEl} class="form-grid">
			{#if step === 1}
				<div>
					<h3 class="step-title">{m.showcase_forms_wizard_step_personal()}</h3>
					<div class="step-fields">
						<FormField label={m.showcase_forms_field_first_name()} error={$errors.firstName?.[0]} required>
							{#snippet children({ fieldId, describedBy })}
								<Input
									id={fieldId}
									name="firstName"
									bind:value={$form.firstName}
									placeholder="Jane"
									error={!!$errors.firstName}
									aria-describedby={describedBy}
								/>
							{/snippet}
						</FormField>

						<FormField label={m.showcase_forms_field_last_name()} error={$errors.lastName?.[0]} required>
							{#snippet children({ fieldId, describedBy })}
								<Input
									id={fieldId}
									name="lastName"
									bind:value={$form.lastName}
									placeholder="Doe"
									error={!!$errors.lastName}
									aria-describedby={describedBy}
								/>
							{/snippet}
						</FormField>

						<FormField label={m.showcase_forms_field_email()} error={$errors.email?.[0]} required>
							{#snippet children({ fieldId, describedBy })}
								<Input
									id={fieldId}
									name="email"
									type="email"
									bind:value={$form.email}
									placeholder="jane@example.com"
									error={!!$errors.email}
									aria-describedby={describedBy}
								/>
							{/snippet}
						</FormField>
					</div>
				</div>
			{:else if step === 2}
				<div>
					<h3 class="step-title">{m.showcase_forms_wizard_step_address()}</h3>
					<div class="step-fields">
						<FormField label={m.showcase_forms_field_street()} error={$errors.street?.[0]} required>
							{#snippet children({ fieldId, describedBy })}
								<Input
									id={fieldId}
									name="street"
									bind:value={$form.street}
									placeholder="123 Main St"
									error={!!$errors.street}
									aria-describedby={describedBy}
								/>
							{/snippet}
						</FormField>

						<FormField label={m.showcase_forms_field_city()} error={$errors.city?.[0]} required>
							{#snippet children({ fieldId, describedBy })}
								<Input
									id={fieldId}
									name="city"
									bind:value={$form.city}
									placeholder="San Francisco"
									error={!!$errors.city}
									aria-describedby={describedBy}
								/>
							{/snippet}
						</FormField>

						<FormField label={m.showcase_forms_field_state()} error={$errors.state?.[0]} required>
							{#snippet children(_)}
								<input type="hidden" name="state" value={$form.state} />
								<Select options={stateOptions} bind:value={$form.state} error={!!$errors.state} />
							{/snippet}
						</FormField>

						<FormField label={m.showcase_forms_field_zip()} error={$errors.zip?.[0]} required>
							{#snippet children({ fieldId, describedBy })}
								<Input
									id={fieldId}
									name="zip"
									inputmode="numeric"
									bind:value={$form.zip}
									placeholder="94102"
									error={!!$errors.zip}
									aria-describedby={describedBy}
								/>
							{/snippet}
						</FormField>
					</div>
				</div>
			{:else}
				<div>
					<h3 class="step-title">{m.showcase_forms_wizard_step_plan()}</h3>
					<div class="step-fields">
						<FormField label={m.showcase_forms_field_plan()} error={$errors.plan?.[0]} required>
							{#snippet children(_)}
								<input type="hidden" name="plan" value={$form.plan} />
								<Select options={planOptions} bind:value={$form.plan} error={!!$errors.plan} />
							{/snippet}
						</FormField>

						<FormField label={m.showcase_forms_field_terms()} error={$errors.terms?.[0]} required>
							{#snippet children(_)}
								<input type="hidden" name="terms" value={$form.terms} />
								<Checkbox
									bind:checked={$form.terms}
									label={m.showcase_forms_wizard_terms_accept()}
									aria-invalid={$errors.terms ? 'true' : undefined}
								/>
							{/snippet}
						</FormField>
					</div>
				</div>
			{/if}

			{#each stepFields.filter((_, i) => i !== step - 1).flat() as field (field)}
				<input type="hidden" name={field} value={$form[field]} />
			{/each}

			<Cluster justify="between" class="pt-2">
				{#if step > 1}
					<Button type="button" variant="outline" onclick={prevStep}>{m.showcase_forms_wizard_back()}</Button>
				{:else}
					<div></div>
				{/if}

				{#if step < totalSteps}
					<Button type="button" onclick={nextStep}>{m.showcase_forms_wizard_next()}</Button>
				{:else}
					<Button type="submit" disabled={$submitting}>
						{#if $delayed}<Spinner size="sm" class="mr-2" />{/if}
						{m.showcase_forms_wizard_complete()}
					</Button>
				{/if}
			</Cluster>
		</form>
	</Card>

	<Alert variant="info" title="Known limitation">
		{#snippet children()}
			<p>The browser back button navigates away — a known limitation of client-side step tracking.</p>
		{/snippet}
	</Alert>
</Stack>

<style>
	.step-title {
		font-size: var(--text-fluid-base);
		font-weight: 600;
		color: var(--color-fg);
		margin-bottom: var(--spacing-4);
	}

	.step-fields {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-5);
	}
</style>

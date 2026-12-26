<script lang="ts">
import { superForm } from 'sveltekit-superforms';
import { valibotClient } from 'sveltekit-superforms/adapters';
import { Alert, Card, FormField, SectionList } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';
import { Button, Checkbox, Input, Select, Spinner, Switch } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { settingsSchema } from '#lib/schemas/showcase/basics.ts';
import type { PageProps } from './$types';

let { data }: PageProps = $props();

// svelte-ignore state_referenced_locally
const {
	form,
	errors,
	enhance,
	submitting,
	delayed,
	tainted,
	isTainted,
	message: formMessage,
} = superForm(data.form, {
	validators: valibotClient(settingsSchema),
	resetForm: false,
});

const changed = $derived(isTainted($tainted));

const timezoneOptions = [
	{ value: 'utc', label: 'UTC' },
	{ value: 'est', label: 'Eastern (EST)' },
	{ value: 'cst', label: 'Central (CST)' },
	{ value: 'pst', label: 'Pacific (PST)' },
	{ value: 'cet', label: 'Central European (CET)' },
];

const languageOptions = [
	{ value: 'en', label: 'English' },
	{ value: 'es', label: 'Spanish' },
	{ value: 'fr', label: 'French' },
	{ value: 'de', label: 'German' },
	{ value: 'ja', label: 'Japanese' },
];
const sections = $derived([
	{ id: 'settings-profile', label: m.showcase_forms_settings_heading_profile() },
	{ id: 'settings-preferences', label: m.showcase_forms_settings_heading_preferences() },
	{ id: 'settings-notifications', label: m.showcase_forms_settings_heading_notifications() },
]);
</script>
<SectionList {sections} />

<Stack gap="6">
	{#if $formMessage}
		<Alert variant="success" title={m.showcase_forms_settings_saved()}>
			{#snippet children()}
				<p>{$formMessage}</p>
			{/snippet}
		</Alert>
	{/if}

	<form method="POST" use:enhance>
		<Stack gap="6">
			<Card id="settings-profile">
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{m.showcase_forms_settings_heading_profile()}</h2>
				{/snippet}

				<div class="form-grid">
					<FormField label={m.showcase_forms_field_display_name()} error={$errors.displayName?.[0]} required>
						{#snippet children({ fieldId, describedBy })}
							<Input
								id={fieldId}
								name="displayName"
								bind:value={$form.displayName}
								error={!!$errors.displayName}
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
								error={!!$errors.email}
								aria-describedby={describedBy}
							/>
						{/snippet}
					</FormField>

					<FormField label={m.showcase_forms_field_website()} error={$errors.website?.[0]} description={m.showcase_forms_settings_website_description()}>
						{#snippet children({ fieldId, describedBy })}
							<Input
								id={fieldId}
								name="website"
								bind:value={$form.website}
								placeholder="https://yoursite.com"
								error={!!$errors.website}
								aria-describedby={describedBy}
							/>
						{/snippet}
					</FormField>
				</div>
			</Card>

			<Card id="settings-preferences">
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{m.showcase_forms_settings_heading_preferences()}</h2>
				{/snippet}

				<div class="form-grid">
					<FormField label={m.showcase_forms_field_timezone()} error={$errors.timezone?.[0]} required>
						{#snippet children(_)}
							<input type="hidden" name="timezone" value={$form.timezone} />
							<Select options={timezoneOptions} bind:value={$form.timezone} error={!!$errors.timezone} />
						{/snippet}
					</FormField>

					<FormField label={m.showcase_forms_field_language()} error={$errors.language?.[0]} required>
						{#snippet children(_)}
							<input type="hidden" name="language" value={$form.language} />
							<Select options={languageOptions} bind:value={$form.language} error={!!$errors.language} />
						{/snippet}
					</FormField>

					<FormField label={m.showcase_forms_field_public_profile()}>
						{#snippet children(_)}
							<input type="hidden" name="publicProfile" value={$form.publicProfile ? 'on' : ''} />
							<Switch bind:checked={$form.publicProfile} label={$form.publicProfile ? 'Visible' : 'Hidden'} />
						{/snippet}
					</FormField>
				</div>
			</Card>

			<Card id="settings-notifications">
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{m.showcase_forms_settings_heading_notifications()}</h2>
				{/snippet}

				<div class="form-grid">
					<FormField label={m.showcase_forms_field_email_notifications()}>
						{#snippet children(_)}
							<Checkbox
								name="emailNotifications"
								bind:checked={$form.emailNotifications}
								label="Receive email notifications for important updates"
							/>
						{/snippet}
					</FormField>

					<FormField label={m.showcase_forms_field_marketing_emails()}>
						{#snippet children(_)}
							<Checkbox
								name="marketingEmails"
								bind:checked={$form.marketingEmails}
								label="Receive marketing and promotional emails"
							/>
						{/snippet}
					</FormField>
				</div>
			</Card>

			<div class="form-actions">
				<Button type="submit" disabled={$submitting || !changed}>
					{#if $delayed}<Spinner size="sm" class="mr-2" />{/if}
					{changed ? m.showcase_forms_save_changes() : m.showcase_forms_no_changes()}
				</Button>
			</div>
		</Stack>
	</form>
</Stack>

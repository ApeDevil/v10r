<script lang="ts">
import { superForm } from 'sveltekit-superforms';
import { valibotClient } from 'sveltekit-superforms/adapters';
import { Alert, Card, FormField } from '#lib/components/composites/index.ts';
import { Cluster, Stack } from '#lib/components/layout/index.ts';
import { Badge, Button, Input, Select, Spinner, Switch, Textarea } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { profileEditSchema } from '#lib/schemas/showcase/advanced.ts';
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
	validators: valibotClient(profileEditSchema),
	resetForm: false,
});

const changed = $derived(isTainted($tainted));

const roleOptions = [
	{ value: 'viewer', label: 'Viewer' },
	{ value: 'editor', label: 'Editor' },
	{ value: 'admin', label: 'Admin' },
	{ value: 'owner', label: 'Owner' },
];
</script>
<Stack gap="6">
	<Card>
		{#snippet header()}
			<Cluster justify="between">
				<div>
					<h2 class="text-fluid-lg font-semibold">{m.showcase_forms_edit_heading()}</h2>
					<p class="text-fluid-sm text-muted">Pre-populated form. Save disabled until changes are detected.</p>
				</div>
				{#if changed}
					<Badge variant="warning">{m.showcase_forms_edit_unsaved()}</Badge>
				{/if}
			</Cluster>
		{/snippet}

		{#if $formMessage}
			<Alert variant="success" title={m.showcase_forms_edit_saved()}>
				{#snippet children()}
					<p>{$formMessage}</p>
				{/snippet}
			</Alert>
		{/if}

		<form method="POST" use:enhance class="form-grid">
			<FormField label={m.showcase_forms_field_name()} error={$errors.name?.[0]} required>
				{#snippet children({ fieldId, describedBy })}
					<Input
						id={fieldId}
						name="name"
						bind:value={$form.name}
						error={!!$errors.name}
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

			<FormField label={m.showcase_forms_field_role()} error={$errors.role?.[0]} required>
				{#snippet children(_)}
					<input type="hidden" name="role" value={$form.role} />
					<Select options={roleOptions} bind:value={$form.role} error={!!$errors.role} />
				{/snippet}
			</FormField>

			<FormField label={m.showcase_forms_field_bio()} error={$errors.bio?.[0]} description={m.showcase_forms_settings_bio_description()}>
				{#snippet children({ fieldId, describedBy })}
					<Textarea
						id={fieldId}
						name="bio"
						bind:value={$form.bio}
						placeholder="Tell us about yourself..."
						rows={3}
						error={!!$errors.bio}
						aria-describedby={describedBy}
					/>
				{/snippet}
			</FormField>

			<FormField label={m.showcase_forms_field_status()}>
				{#snippet children(_)}
					<input type="hidden" name="active" value={$form.active ? 'on' : ''} />
					<Switch bind:checked={$form.active} label={$form.active ? 'Active' : 'Inactive'} />
				{/snippet}
			</FormField>

			<div class="form-actions">
				<Button type="submit" disabled={$submitting || !changed}>
					{#if $delayed}<Spinner size="sm" class="mr-2" />{/if}
					{changed ? m.showcase_forms_save_changes() : m.showcase_forms_no_changes()}
				</Button>
			</div>
		</form>
	</Card>
</Stack>

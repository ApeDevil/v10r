<script lang="ts">
import { Alert, Card, StepUpDialog } from '#lib/components/composites/index.ts';
import { Button, Input, Spinner } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { ActionResult } from '$app/forms';
import { enhance as formEnhance } from '$app/forms';

let deleting = $state(false);
let confirmDelete = $state(false);
let deleteConfirmText = $state('');
/**
 * Server-supplied refusal text from the deleteAccount action (e.g. the 409 raised when the
 * last configured admin still owns posts/grants). Rendered verbatim like `avatarError` —
 * the operator-facing wording lives server-side, so there is no message key for it.
 */
let deleteError = $state<string | null>(null);

// Step-up: deleteAccount 403s with stepUpRequired when TOTP is enrolled and the
// freshness window has lapsed — the dialog verifies, then resubmits the original
// form so in-flight state (the typed DELETE) survives.
let stepUpOpen = $state(false);
let pendingStepUpForm = $state<HTMLFormElement | null>(null);

function interceptStepUp(result: ActionResult, formElement: HTMLFormElement): boolean {
	if (result.type === 'failure' && (result.data as { stepUpRequired?: boolean } | undefined)?.stepUpRequired) {
		pendingStepUpForm = formElement;
		stepUpOpen = true;
		return true;
	}
	return false;
}

function onStepUpVerified() {
	pendingStepUpForm?.requestSubmit();
	pendingStepUpForm = null;
}
</script>

<Card>
	{#snippet header()}
		<h2 class="text-fluid-lg font-semibold text-error">{m.account_heading_danger()}</h2>
	{/snippet}

	<p class="text-sm text-muted mb-4">
		{m.account_delete_description()}
	</p>

	{#if !confirmDelete}
		<Button variant="destructive" onclick={() => (confirmDelete = true)}>
			<span class="i-lucide-trash-2 h-4 w-4 mr-1" ></span>
			{m.account_delete_button()}
		</Button>
	{:else}
		<Alert variant="error" title={m.account_delete_confirm_title()}>
			{#snippet children()}
				<p>{m.account_delete_confirm_body()}</p>
				<p class="text-sm mt-2">{m.account_delete_confirm_instruction()}</p>
				<Input
					type="text"
					bind:value={deleteConfirmText}
					placeholder="DELETE"
					class="delete-confirm-input"
					autocomplete="off"
					aria-label={m.account_delete_confirm_aria()}
				/>
				<div class="flex gap-3 mt-4">
					<form
						method="POST"
						action="{localizeHref('/account/settings')}?/deleteAccount"
						use:formEnhance={({ formElement }) => {
							deleting = true;
							deleteError = null;
							return async ({ result, update }) => {
								if (result.type === 'failure') {
									deleteError = (result.data as { error?: string } | undefined)?.error ?? null;
								}
								if (!interceptStepUp(result, formElement)) await update();
								deleting = false;
							};
						}}
					>
						<input type="hidden" name="confirmation" value={deleteConfirmText} />
						<Button type="submit" variant="destructive" disabled={deleting || deleteConfirmText !== 'DELETE'}>
							{#if deleting}
								<Spinner size="xs" class="mr-2" />
							{/if}
							{m.account_delete_confirm_submit()}
						</Button>
					</form>
					<Button variant="outline" onclick={() => { confirmDelete = false; deleteConfirmText = ''; }}>
						{m.admin_action_cancel()}
					</Button>
				</div>
				{#if deleteError}
					<p class="text-fluid-xs text-error mt-3" role="alert">{deleteError}</p>
				{/if}
			{/snippet}
		</Alert>
	{/if}
</Card>

<StepUpDialog
bind:open={stepUpOpen}
onverified={onStepUpVerified}
oncancel={() => (pendingStepUpForm = null)}
/>

<script lang="ts">
import RecoveryCodes from '#lib/components/account/RecoveryCodes.svelte';
import { Card, ConfirmDialog } from '#lib/components/composites/index.ts';
import { Button, Spinner } from '#lib/components/primitives/index.ts';
import { fillSignInCopy } from '#lib/device-sign-in/device-sign-in-client.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import type { ActionResult, SubmitFunction } from '$app/forms';
import { enhance } from '$app/forms';
import { refreshAll } from '$app/navigation';
import type { WaysInCopy } from '../ways-in-copy.ts';

interface Props {
	copy: WaysInCopy;
	left: number;
	createdOn: string;
	/** Codes a browser without scripts got back with the page. */
	postedCodes: string[] | null;
	action?: string;
	/** Opens what the refusal asks for and submits again afterwards; false when the refusal is final. */
	settleRefusal: (result: ActionResult, form: HTMLFormElement) => boolean;
}

let { copy, left, createdOn, postedCodes, action = '?/createRecoveryCodes', settleRefusal }: Props = $props();

const toast = getToast();

let newCodes = $state<string[] | null>(null);
let dismissed = $state(false);
let creating = $state(false);
let confirming = $state(false);
let replacementAgreed = $state(false);
let form = $state<HTMLFormElement | null>(null);

const shownCodes = $derived(dismissed ? null : (newCodes ?? postedCodes));

const create: SubmitFunction = ({ formElement, cancel }) => {
	if (left > 0 && !replacementAgreed) {
		cancel();
		confirming = true;
		return;
	}
	creating = true;
	return async ({ result }) => {
		creating = false;
		if (settleRefusal(result, formElement)) return;
		replacementAgreed = false;
		if (result.type !== 'success' || !result.data) {
			toast.error(copy.recoveryFailed);
			return;
		}
		newCodes = result.data.recoveryCodes as string[];
		dismissed = false;
		await refreshAll();
	};
};

function replace() {
	confirming = false;
	replacementAgreed = true;
	form?.requestSubmit();
}

function dismiss() {
	dismissed = true;
	newCodes = null;
}
</script>

<Card>
	{#snippet header()}
		<h2 class="text-fluid-lg font-semibold">{copy.recoveryHeading}</h2>
	{/snippet}
	<div class="stack">
		<p class="text-sm text-muted">{copy.recoveryBody}</p>

		{#if shownCodes}
			<RecoveryCodes {copy} codes={shownCodes} onsaved={dismiss} />
		{/if}

		<p class="text-sm">
			{left > 0
				? fillSignInCopy(copy.recoveryLeft, { count: String(left), date: createdOn })
				: copy.recoveryNone}
		</p>
		<form method="POST" {action} bind:this={form} use:enhance={create}>
			<Button
				type="submit"
				variant={left > 0 ? 'outline' : 'default'}
				icon={left > 0 ? 'i-lucide-refresh-cw' : 'i-lucide-life-buoy'}
				disabled={creating}
			>
				{#if creating}<Spinner size="xs" class="mr-2" />{/if}
				{left > 0 ? copy.recoveryReplace : copy.recoveryCreate}
			</Button>
		</form>
	</div>
</Card>

<ConfirmDialog
	bind:open={confirming}
	title={copy.recoveryReplaceTitle}
	description={copy.recoveryReplaceBody}
	confirmLabel={copy.recoveryReplace}
	onconfirm={replace}
	oncancel={() => (confirming = false)}
/>

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.stack p {
		margin: 0;
	}
</style>

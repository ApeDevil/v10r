<script lang="ts">
import { Alert, Card } from '#lib/components/composites/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import type { ActionResult } from '$app/forms';
import { refreshAll } from '$app/navigation';
import FreshSignInDialog from '../../account/security/_components/FreshSignInDialog.svelte';
import RecoveryCodesCard from '../../account/security/_components/RecoveryCodesCard.svelte';
import AddPasskeyButton from '../_components/AddPasskeyButton.svelte';

let { data } = $props();

const copy = $derived(data.copy);
const toast = getToast();

let signingInAgain = $state(false);

function explainRefusal(result: ActionResult): boolean {
	if (result.type !== 'failure') return false;
	if (result.data?.freshSignInRequired || result.data?.stepUpRequired) signingInAgain = true;
	else toast.error(data.waysInCopy.tooMany);
	return true;
}
</script>

<div class="keep-access">
	<Card>
		{#snippet header()}
			<h1 class="text-fluid-xl font-bold">{copy.title}</h1>
		{/snippet}
		<div class="stack">
			<Alert
				variant={data.secondWayIn ? 'success' : 'warning'}
				description={data.secondWayIn ? copy.done : copy.body}
			/>
			{#if !data.secondWayIn}
				<p>{copy.choose}</p>
			{/if}
			{#if data.passkeysEnabled && !data.hasPasskey}
				<p class="text-sm text-muted">{copy.passkey}</p>
				<AddPasskeyButton {copy} onadded={() => void refreshAll()} onexpired={() => (signingInAgain = true)} />
			{/if}
			<p class="text-sm text-muted">{copy.codes}</p>
		</div>
	</Card>

	<RecoveryCodesCard
		copy={data.waysInCopy}
		left={data.recoveryCodesLeft}
		createdOn={data.recoveryCodesCreatedOn}
		postedCodes={null}
		action="{localizeHref('/account/security')}?/createRecoveryCodes"
		settleRefusal={explainRefusal}
	/>

	<Button
		href={data.returnTo}
		variant={data.secondWayIn ? 'default' : 'ghost'}
		icon="i-lucide-arrow-right"
		data-sveltekit-reload
	>
		{data.secondWayIn ? copy.proceed : copy.later}
	</Button>
</div>

<FreshSignInDialog
	bind:open={signingInAgain}
	copy={data.waysInCopy}
	hasPasskey={data.hasPasskey}
	providers={data.linkedProviders}
	askedFrom={data.askedFrom}
	onproven={() => {}}
/>

<style>
	.keep-access {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: var(--spacing-4);
		max-width: 36rem;
		min-height: 100vh;
		margin: 0 auto;
		padding: var(--spacing-4);
	}

	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.stack p {
		margin: 0;
	}
</style>

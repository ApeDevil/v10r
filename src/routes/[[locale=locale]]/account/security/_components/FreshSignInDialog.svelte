<script lang="ts">
import { authClient } from '#lib/auth-client.ts';
import { Button, Dialog } from '#lib/components/primitives/index.ts';
import { fillSignInCopy } from '#lib/device-sign-in/device-sign-in-client.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import { SIGN_IN_PROVIDERS, type SignInProviderId } from '#lib/sign-in-providers.ts';
import { forgetAccountShell } from '#lib/state/account-shell.svelte.ts';
import { goto } from '$app/navigation';
import type { WaysInCopy } from '../ways-in-copy.ts';

interface Props {
	open: boolean;
	copy: WaysInCopy;
	hasPasskey: boolean;
	providers: readonly SignInProviderId[];
	/** The page that asked, without a language prefix. */
	askedFrom?: string;
	onproven: () => void;
}

let { open = $bindable(), copy, hasPasskey, providers, askedFrom = '/account/security', onproven }: Props = $props();

const emailCounts = $derived(!hasPasskey && providers.length === 0);

let busy = $state(false);
let failed = $state(false);

async function attempt(signIn: () => Promise<boolean>) {
	if (busy) return;
	busy = true;
	failed = false;
	try {
		failed = !(await signIn());
	} catch {
		failed = true;
	} finally {
		busy = false;
	}
}

const withPasskey = () =>
	attempt(async () => {
		const result = await authClient.signIn.passkey();
		if (result?.error) return false;
		open = false;
		onproven();
		return true;
	});

const withProvider = (provider: SignInProviderId) =>
	attempt(async () => {
		const back = localizeHref(askedFrom);
		const result = await authClient.signIn.social({ provider, callbackURL: back, errorCallbackURL: back });
		return !result.error;
	});

const signInAgain = () =>
	attempt(async () => {
		const { error } = await authClient.signOut();
		if (error) return false;
		forgetAccountShell();
		await goto(`${localizeHref('/auth/login')}?returnTo=${encodeURIComponent(askedFrom)}`, { refreshAll: true });
		return true;
	});
</script>

<Dialog bind:open title={copy.freshTitle} description={copy.freshBody}>
	{#if failed}
		<p class="failed" role="alert">
			<span class="i-lucide-alert-circle" aria-hidden="true"></span>
			{copy.freshFailed}
		</p>
	{/if}
	<div class="ways">
		{#if hasPasskey}
			<Button icon="i-lucide-fingerprint" disabled={busy} onclick={withPasskey}>{copy.freshPasskey}</Button>
		{/if}
		{#each SIGN_IN_PROVIDERS.filter(({ id }) => providers.includes(id)) as provider (provider.id)}
			<Button variant="outline" icon={provider.icon} disabled={busy} onclick={() => withProvider(provider.id)}>
				{fillSignInCopy(copy.freshProvider, { provider: provider.name })}
			</Button>
		{/each}
		{#if emailCounts}
			<Button icon="i-lucide-log-in" disabled={busy} onclick={signInAgain}>{copy.freshEmail}</Button>
		{/if}
		<Button variant="outline" icon="i-lucide-life-buoy" href={localizeHref('/auth/recovery')}>{copy.freshCode}</Button>
		<Button variant="ghost" icon="i-lucide-x" onclick={() => (open = false)}>{copy.freshCancel}</Button>
	</div>
	{#if !emailCounts}
		<p class="text-sm text-muted">{copy.freshEmailNotEnough}</p>
	{/if}
</Dialog>

<style>
	.ways {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}

	.failed {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		margin: 0;
		color: var(--color-error-fg);
		font-size: 0.875rem;
	}
</style>

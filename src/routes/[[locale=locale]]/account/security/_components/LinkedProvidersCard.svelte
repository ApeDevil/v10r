<script lang="ts">
import { authClient } from '#lib/auth-client.ts';
import { Alert, Card } from '#lib/components/composites/index.ts';
import { Badge, Button } from '#lib/components/primitives/index.ts';
import { fillSignInCopy } from '#lib/device-sign-in/device-sign-in-client.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { SIGN_IN_PROVIDERS, type SignInProviderId, signInProviderName } from '#lib/sign-in-providers.ts';
import type { WaysInCopy } from '../ways-in-copy.ts';

interface Props {
	copy: WaysInCopy;
	linked: readonly { id: string; provider: string }[];
	offered: readonly SignInProviderId[];
	linkProblem: 'taken' | 'failed' | null;
	/** Opens what the refusal asks for and runs the retry afterwards; false when the refusal is final. */
	settleRefusal: (code: string | undefined, retry: () => void) => boolean;
	onunlink: (provider: { id: string; provider: string }) => void;
}

let { copy, linked, offered, linkProblem, settleRefusal, onunlink }: Props = $props();

let linking = $state(false);
let failed = $state(false);

const unlinked = $derived(
	SIGN_IN_PROVIDERS.filter(({ id }) => offered.includes(id) && !linked.some(({ provider }) => provider === id)),
);
const problem = $derived(
	linkProblem === 'taken' ? copy.providerTaken : linkProblem || failed ? copy.providerLinkFailed : null,
);

async function link(provider: SignInProviderId) {
	if (linking) return;
	linking = true;
	failed = false;
	const back = localizeHref('/account/security');
	const { error } = await authClient.linkSocial({ provider, callbackURL: back, errorCallbackURL: back });
	if (error) {
		linking = false;
		failed = !settleRefusal(error.code, () => void link(provider));
	}
}
</script>

<Card>
	{#snippet header()}
		<h2 class="text-fluid-lg font-semibold">{m.account_heading_linked_accounts()}</h2>
	{/snippet}
	{#if problem}
		<Alert variant="error" description={problem} />
	{/if}
	{#if linked.length > 0}
		<ul>
			{#each linked as account (account.id)}
				<li>
					<span class="provider">
						{signInProviderName(account.provider)}
						<Badge variant="success">{m.account_badge_connected()}</Badge>
					</span>
					<Button size="sm" variant="outline" icon="i-lucide-unlink" onclick={() => onunlink(account)}>
						{fillSignInCopy(copy.providerUnlink, { provider: signInProviderName(account.provider) })}
					</Button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text-sm text-muted">{m.account_dashboard_no_linked_accounts()}</p>
	{/if}
	{#if unlinked.length > 0}
		<div class="actions">
			{#each unlinked as provider (provider.id)}
				<Button variant="outline" icon={provider.icon} disabled={linking} onclick={() => link(provider.id)}>
					{fillSignInCopy(copy.providerLink, { provider: provider.name })}
				</Button>
			{/each}
		</div>
	{/if}
</Card>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
		min-height: 2.75rem;
	}

	.provider {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-top: var(--spacing-4);
	}
</style>

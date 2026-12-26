<svelte:options css="injected" />

<script lang="ts" module>
export interface SandboxAttemptView {
	id: string;
	cents: number;
	status: string;
	credited: boolean;
}

export interface PaymentsSandboxView {
	ready: boolean;
	reason: string | null;
	presetCents: number;
	requestKey: string;
	dashboardUrl: string;
	refusal: string | null;
	attempt: SandboxAttemptView | null;
}
</script>

<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';

let { view }: { view: PaymentsSandboxView } = $props();

const euros = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' });
const amountOf = (cents: number) => euros.format(cents / 100);

const REASONS: Record<string, string> = {
	key_not_sandbox: 'STRIPE_SANDBOX_SECRET_KEY is missing or not a sk_test_ / rk_test_ key.',
	webhook_secret_missing: 'STRIPE_SANDBOX_WEBHOOK_SECRET is missing or not a whsec_ secret.',
	storage_missing:
		'PAYMENTS_SANDBOX_DATABASE_URL, PAYMENTS_SANDBOX_NEON_ENDPOINT, PAYMENTS_SANDBOX_DATABASE_NAME or PAYMENTS_SANDBOX_DATABASE_ROLE is missing.',
	storage_ambiguous:
		'PAYMENTS_SANDBOX_DATABASE_URL is not one unambiguous Neon address (direct or -pooler host, port 5432, no host, port, user or endpoint overrides).',
	storage_identity_mismatch:
		'The database address, or the connected session, is not the declared sandbox endpoint, database and role.',
	storage_not_isolated: "The sandbox database shares the app database's endpoint or role.",
	storage_privileged_role:
		'The sandbox role is privileged (superuser, neon_superuser, CREATEROLE, CREATEDB or BYPASSRLS). Use a role created in SQL.',
};

const REFUSALS: Record<string, string> = {
	attempt_limit_reached: 'The hourly attempt limit is reached. Try again later.',
	request_key_conflict: 'This form was already used for another amount. Reload the page.',
	start_failed: 'Stripe refused to start the Checkout Session. Nothing was charged.',
	start_unconfirmed: 'Stripe did not confirm in time. Submit the same form again to resume.',
	not_open: 'This form already started an attempt that is no longer open. Reload the page.',
};
</script>

<svelte:head>
	<title>Payments sandbox</title>
</svelte:head>

<main class="sandbox">
	<p class="banner" role="note">
		<strong>Stripe Sandbox · test only.</strong> Test keys and test storage; no live mode exists. Only Stripe's signed
		event records a payment, never this page.
	</p>

	<h1>Payments sandbox</h1>

	{#if view.ready}
		<p data-testid="sandbox-status">Sandbox ready.</p>
		<form method="POST" class="stack">
			<input type="hidden" name="cents" value={String(view.presetCents)} />
			<input type="hidden" name="requestKey" value={view.requestKey} />
			<Button type="submit">Contribute {amountOf(view.presetCents)} in Stripe Checkout</Button>
		</form>
		<p class="hint">Pay with 4242 4242 4242 4242; decline with 4000 0000 0000 0002.</p>
	{:else}
		<p data-testid="sandbox-status">Disabled: {REASONS[view.reason ?? ''] ?? view.reason}</p>
	{/if}

	{#if view.refusal}
		<p class="refusal" role="alert">{REFUSALS[view.refusal] ?? `Refused: ${view.refusal}.`}</p>
	{/if}

	{#if view.attempt}
		<h2>Verified result</h2>
		<dl class="facts">
			<dt>Attempt</dt>
			<dd><code>{view.attempt.id}</code></dd>
			<dt>Amount</dt>
			<dd>{amountOf(view.attempt.cents)}</dd>
			<dt>Status</dt>
			<dd data-testid="attempt-status">{view.attempt.status}</dd>
			<dt>Credit</dt>
			<dd data-testid="attempt-credit">{view.attempt.credited ? 'credited once' : 'not credited'}</dd>
		</dl>
		{#if view.attempt.status === 'open' || view.attempt.status === 'processing'}
			<p class="hint">Waiting for Stripe's signed event. Reload to see the recorded status.</p>
		{/if}
	{/if}

	<p><a href={view.dashboardUrl} target="_blank" rel="noopener noreferrer">Open the Stripe Sandbox dashboard</a></p>
</main>

<style>
	.sandbox {
		max-width: 40rem;
		margin: 2rem auto;
		padding: 0 1rem;
		font-family: system-ui, sans-serif;
		line-height: 1.5;
	}

	.banner {
		padding: 0.75rem 1rem;
		border: 1px solid currentColor;
		border-radius: var(--radius-lg);
	}

	.stack {
		display: grid;
		gap: 0.75rem;
		justify-items: start;
	}

	.hint {
		color: var(--color-muted);
	}

	.refusal {
		font-weight: 600;
	}

	.facts {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.25rem 1rem;
	}
</style>

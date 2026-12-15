<svelte:options css="injected" />

<script lang="ts" module>
export interface AttemptView {
	id: string;
	cents: number;
	status: string;
	checkoutPath: string;
	credited: boolean;
}

export type SimulatorView =
	| {
			kind: 'start';
			presetCents: number;
			minCents: number;
			maxCents: number;
			requestKey: string;
			refusal?: string;
			attempts: AttemptView[];
	  }
	| { kind: 'checkout'; checkout: AttemptView; result?: { kind: string; outcome?: string } };
</script>

<script lang="ts">
import { Button, Input } from '#lib/components/primitives/index.ts';

let { view }: { view: SimulatorView } = $props();

const euros = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' });
const amountOf = (cents: number) => euros.format(cents / 100);

const OUTCOMES: Record<string, string> = {
	applied: 'Notification applied to the attempt.',
	duplicate: 'Notification already processed: nothing changed.',
	unchanged: 'Notification recorded; the attempt was already in that status.',
	conflict: 'Notification conflicts with a settled attempt: recorded for review, not credited.',
	mismatch: 'Notification does not match the attempt: recorded, not credited.',
	unknown_session: 'Notification names an unknown checkout: recorded, not credited.',
	refused_live: 'A live notification was refused before any write.',
};

const REFUSALS: Record<string, string> = {
	not_integer_cents: 'Enter a whole number of cents.',
	below_minimum: 'The amount is below the minimum.',
	above_maximum: 'The amount is above the maximum.',
	unsupported_currency: 'Only EUR is accepted.',
	allowance_spent: 'The simulator reached its attempt allowance; restart the dev server.',
	session_allowance_spent: 'This browser reached its attempt allowance; open the simulator in a new private window.',
};
</script>

<svelte:head>
	<title>Contribution simulator (development only)</title>
</svelte:head>

<main class="simulator">
	<p class="banner" role="note">
		<strong>Development only · Simulator.</strong> Synthetic data in an in-memory store. No money moves, no card is
		read, no request leaves this machine, no script runs, and no credential is used.
	</p>

	{#if view.kind === 'start'}
		<h1>Contribute</h1>
		<form method="POST" class="stack">
			<input type="hidden" name="requestKey" value={view.requestKey} />
			<label for="cents">Amount in euro cents ({amountOf(view.minCents)} to {amountOf(view.maxCents)})</label>
			<Input id="cents" name="cents" inputmode="numeric" value={String(view.presetCents)} />
			{#if view.refusal}
				<p class="refusal" role="alert">{REFUSALS[view.refusal] ?? `Refused: ${view.refusal}.`}</p>
			{/if}
			<Button type="submit">Contribute (preset {amountOf(view.presetCents)})</Button>
		</form>

		<h2>Your attempts in this browser</h2>
		{#if view.attempts.length === 0}
			<p>None yet. Starting again after a decline or a cancel is a new attempt; an older open attempt expires.</p>
		{:else}
			<ul class="attempts">
				{#each view.attempts as attempt (attempt.id)}
					<li data-status={attempt.status}>
						<a href={attempt.checkoutPath}>{amountOf(attempt.cents)}</a>
						<span>{attempt.status}</span>
						<span>{attempt.credited ? 'credited once' : 'not credited'}</span>
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		{@const checkout = view.checkout}
		<h1>{checkout.status === 'open' ? 'Simulated checkout' : 'Contribution status'}</h1>
		<dl class="facts">
			<dt>Amount</dt>
			<dd>{amountOf(checkout.cents)}</dd>
			<dt>Attempt</dt>
			<dd><code>{checkout.id}</code></dd>
			<dt>Status</dt>
			<dd data-testid="attempt-status">{checkout.status}</dd>
			<dt>Credit</dt>
			<dd data-testid="attempt-credit">{checkout.credited ? 'credited once' : 'not credited'}</dd>
		</dl>

		{#if view.result}
			<p class="result" role="status" data-testid="result">
				{#if view.result.kind === 'declined'}
					Card declined (simulated). The attempt stays open and nothing is credited: try again or cancel.
				{:else if view.result.kind === 'recorded' && view.result.outcome}
					{OUTCOMES[view.result.outcome] ?? view.result.outcome}
				{:else}
					This checkout is no longer open.
				{/if}
			</p>
		{/if}

		<form method="POST" class="stack">
			{#if checkout.status === 'open'}
				<p>Choose what the hosted payment page would answer. Stripe's test cards are named for orientation only.</p>
				<Button type="submit" name="intent" value="pay">Pay (succeeds, like 4242 4242 4242 4242)</Button>
				<Button type="submit" name="intent" value="decline">Pay (declined, like 4000 0000 0000 0002)</Button>
				<Button type="submit" name="intent" value="cancel">Cancel and return</Button>
			{:else}
				<p>This page only reads the stored status; it never credits.</p>
				<Button type="submit" name="intent" value="redeliver">Deliver the provider notification again</Button>
			{/if}
		</form>
		<p><a href="/payments-simulator">Back to the contribution form</a></p>
	{/if}
</main>

<style>
	:global(html) {
		color-scheme: light dark;
		font-family: system-ui, sans-serif;
		line-height: 1.5;
	}

	.simulator {
		max-width: 40rem;
		margin: 0 auto;
		padding: 1.5rem 1rem;
		display: grid;
		gap: 1rem;
	}

	.banner {
		padding: 0.75rem 1rem;
		border: 2px dashed Mark;
		border-radius: 0.375rem;
	}

	.stack {
		display: grid;
		gap: 0.75rem;
	}

	.stack :global(button),
	.stack :global(input) {
		font: inherit;
		padding: 0.5rem 0.75rem;
	}

	.refusal {
		font-weight: 600;
	}

	.result {
		padding: 0.75rem;
		border-left: 3px solid Highlight;
	}

	.attempts {
		display: grid;
		gap: 0.5rem;
		padding: 0;
		list-style: none;
	}

	.attempts li {
		display: flex;
		gap: 1rem;
	}

	.facts {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.25rem 1rem;
	}
</style>

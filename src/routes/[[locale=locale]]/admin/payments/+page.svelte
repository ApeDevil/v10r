<script lang="ts">
import { Card } from '#lib/components/composites/index.ts';
import { Stack } from '#lib/components/layout/index.ts';
import { Badge, Button } from '#lib/components/primitives/index.ts';

let { data, form } = $props();

const euros = (cents: number) => `€${(cents / 100).toFixed(2)}`;
</script>

<Stack gap="6">
	<Card>
		{#snippet header()}
			<h2 class="text-fluid-lg font-semibold">Stripe Sandbox</h2>
		{/snippet}
		<Stack gap="4">
			{#if data.sandbox.enabled}
				<p><Badge variant="success">Sandbox ready</Badge> Test keys, test storage, no live mode.</p>
				<form method="POST" action="?/start">
					<input type="hidden" name="cents" value={data.presetCents} />
					<input type="hidden" name="requestKey" value={data.requestKey} />
					<Button type="submit">Contribute {euros(data.presetCents)} in Stripe Checkout</Button>
				</form>
				<p class="hint">Pay with 4242 4242 4242 4242, decline with 4000 0000 0000 0002. Only the signed webhook records a payment.</p>
			{:else}
				<p><Badge variant="secondary">Disabled</Badge> {data.sandbox.reason}</p>
			{/if}
			{#if form?.refusal}
				<p role="alert"><Badge variant="error">Refused</Badge> {form.refusal}</p>
			{/if}
		</Stack>
	</Card>

	{#if data.attempt}
		<Card>
			{#snippet header()}
				<h2 class="text-fluid-lg font-semibold">Verified result</h2>
			{/snippet}
			<dl class="result">
				<dt>Attempt</dt>
				<dd><code>{data.attempt.id}</code></dd>
				<dt>Amount</dt>
				<dd>{euros(data.attempt.cents)}</dd>
				<dt>Status</dt>
				<dd><Badge variant={data.attempt.status === 'paid' ? 'success' : 'secondary'}>{data.attempt.status}</Badge></dd>
				<dt>Credited</dt>
				<dd>{data.attempt.credited ? 'yes, once' : 'no'}</dd>
			</dl>
			{#if data.attempt.status === 'open' || data.attempt.status === 'processing'}
				<p class="hint">Waiting for Stripe's signed event. Reload to see the recorded status.</p>
			{/if}
		</Card>
	{/if}

	<p><a href={data.dashboardUrl} target="_blank" rel="noopener noreferrer">Open the Stripe Sandbox dashboard</a></p>
</Stack>

<style>
	.hint {
		color: var(--color-muted);
	}

	.result {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--spacing-2) var(--spacing-4);
	}
</style>

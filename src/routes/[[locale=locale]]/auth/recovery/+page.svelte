<script lang="ts">
import { authClient } from '#lib/auth-client.ts';
import { Alert, Card } from '#lib/components/composites/index.ts';
import { Button, Input, Spinner } from '#lib/components/primitives/index.ts';
import { fillSignInCopy } from '#lib/device-sign-in/device-sign-in-client.ts';

let { data, form } = $props();

const copy = $derived(data.copy);
const refusal = $derived(
	form?.problem === 'too-many' ? copy.tooMany : form?.problem === 'refused' ? copy.refused : null,
);

let adding = $state(false);
let added = $state(false);
let addProblem = $state<string | null>(null);

function dismissedByPerson(message: string | undefined): boolean {
	return !!message && /not.?allowed|abort/i.test(message);
}

async function addPasskey() {
	if (adding) return;
	adding = true;
	addProblem = null;
	try {
		const result = await authClient.passkey.addPasskey();
		const error = result?.error as { code?: string; message?: string } | null | undefined;
		if (!error) added = true;
		else if (error.code === 'FRESH_SIGN_IN_REQUIRED' || error.code === 'STEP_UP_REQUIRED') addProblem = copy.expired;
		else if (!dismissedByPerson(error.message)) addProblem = copy.passkeyFailed;
	} catch (error) {
		if (!dismissedByPerson(error instanceof Error ? error.message : undefined)) addProblem = copy.passkeyFailed;
	} finally {
		adding = false;
	}
}
</script>

<div class="recovery-page">
	<Card class="recovery-card">
		{#snippet header()}
			<h1 class="text-fluid-xl font-bold">{copy.title}</h1>
		{/snippet}
		<div class="stack">
			{#if data.providerProblem}
				<Alert variant="warning" description={data.providerProblem === 'not-linked' ? copy.notLinked : copy.providerFailed} />
			{/if}

			{#if data.recovered}
				<p>{fillSignInCopy(copy.signedIn, { email: data.recovered.email })}</p>
				{#if added}
					<Alert variant="success" description={copy.passkeyAdded} />
				{:else if data.passkeysEnabled}
					<p>{copy.next}</p>
					{#if addProblem}
						<Alert variant="error" description={addProblem} />
					{/if}
					<Button icon="i-lucide-fingerprint" size="lg" disabled={adding} onclick={addPasskey}>
						{#if adding}<Spinner size="sm" class="mr-2" />{/if}
						{copy.addPasskey}
					</Button>
				{/if}
				<p class="text-sm text-muted">
					{fillSignInCopy(copy.codesLeft, { count: String(data.recovered.codesLeft) })}
				</p>
				<Button variant="outline" icon="i-lucide-shield-check" href={data.securityHref}>{copy.security}</Button>
			{:else}
				<p>{copy.intro}</p>
				<p class="text-sm text-muted">{copy.effect}</p>
				{#if refusal}
					<div id="recovery-refusal"><Alert variant="error" description={refusal} /></div>
				{/if}
				<form method="POST" class="stack">
					<label class="code-field">
						<span class="text-sm">{copy.codeLabel}</span>
						<Input
							name="code"
							class="code-input"
							autocomplete="off"
							autocapitalize="characters"
							spellcheck={false}
							placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
							maxlength={64}
							required
							aria-invalid={refusal ? 'true' : undefined}
							aria-describedby={refusal ? 'recovery-refusal' : undefined}
						/>
					</label>
					<Button type="submit" size="lg" icon="i-lucide-life-buoy">{copy.submit}</Button>
				</form>
				<p class="text-sm text-muted">{copy.noCode}</p>
				<Button variant="ghost" icon="i-lucide-arrow-left" href={data.signInHref}>{copy.back}</Button>
			{/if}
		</div>
	</Card>
</div>

<style>
	.recovery-page {
		display: flex;
		justify-content: center;
		min-height: 100vh;
		padding: var(--spacing-4);
	}

	.recovery-page :global(.recovery-card) {
		width: 100%;
		max-width: 32rem;
		align-self: center;
	}

	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.stack p {
		margin: 0;
	}

	.code-field {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.code-field :global(.code-input) {
		font-family: monospace;
		text-transform: uppercase;
	}
</style>

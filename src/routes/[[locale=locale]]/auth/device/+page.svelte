<script lang="ts">
import { onMount } from 'svelte';
import { authClient } from '#lib/auth-client.ts';
import { Alert, Card, StepUpDialog } from '#lib/components/composites/index.ts';
import { Button, Input } from '#lib/components/primitives/index.ts';
import {
	decisionOutcome,
	deviceSignInCall,
	fillSignInCopy,
	isCompleteSignInCode,
	type SignInDecisionOutcome,
	signInCodeFromFragment,
	typedSignInCode,
} from '#lib/device-sign-in/device-sign-in-client.ts';
import type { DeviceSignInApprovalWire, DeviceSignInDecisionWire } from '#lib/device-sign-in/device-sign-in-wire.ts';
import { requesterDevice } from '#lib/device-sign-in/requester-device.ts';
import { forgetAccountShell } from '#lib/state/account-shell.svelte.ts';
import { goto } from '$app/navigation';

let { data } = $props();
const copy = $derived(data.copy);

const SCANNED_CODE_KEY = 'v10r:device-sign-in-code';
const SCANNED_CODE_TTL_MS = 5 * 60 * 1000;

type Phase = 'enter' | 'review' | 'verify' | 'done';

let phase = $state<Phase>('enter');
let code = $state('');
let request = $state<DeviceSignInApprovalWire | null>(null);
let outcome = $state<SignInDecisionOutcome | null>(null);
let notice = $state<string | null>(null);
let busy = $state(false);
let stepUpOpen = $state(false);
// svelte-ignore state_referenced_locally
let verified = $state(!data.needsVerification);

function clock(iso: string): string {
	return new Date(iso).toLocaleTimeString(document.documentElement.lang || undefined, {
		hour: '2-digit',
		minute: '2-digit',
	});
}

function failureText(status: number): string {
	return status === 429 ? copy.errorRate : copy.errorGeneric;
}

function keepScannedCode(scanned: string) {
	try {
		sessionStorage.setItem(SCANNED_CODE_KEY, JSON.stringify({ code: scanned, at: Date.now() }));
	} catch {}
}

function takeScannedCode(): string | null {
	try {
		const kept = sessionStorage.getItem(SCANNED_CODE_KEY);
		sessionStorage.removeItem(SCANNED_CODE_KEY);
		if (!kept) return null;
		const parsed = JSON.parse(kept) as { code?: string; at?: number };
		if (!parsed.code || !parsed.at || Date.now() - parsed.at > SCANNED_CODE_TTL_MS) return null;
		return typedSignInCode(parsed.code);
	} catch {
		return null;
	}
}

async function act(run: () => Promise<void>) {
	if (busy) return;
	busy = true;
	notice = null;
	try {
		await run();
	} finally {
		busy = false;
	}
}

const enterCode = (event: SubmitEvent) => {
	event.preventDefault();
	return act(async () => {
		const answer = await deviceSignInCall<DeviceSignInApprovalWire>('/approvals', 'POST', { code });
		if (!answer.ok) {
			notice = answer.status === 404 ? copy.codeUnavailable : failureText(answer.status);
			return;
		}
		request = answer.data;
		code = '';
		phase = 'review';
	});
};

const decide = (decision: 'approve' | 'deny') =>
	act(async () => {
		if (!request) return;
		const answer = await deviceSignInCall<DeviceSignInDecisionWire>(
			`/approvals/${encodeURIComponent(request.requestId)}`,
			'POST',
			{ decision },
		);
		const decided = decisionOutcome(answer);
		if (decided === 'verify-again') {
			verified = false;
			phase = 'verify';
			return;
		}
		if (decided === 'failed') {
			notice = failureText(answer.ok ? 0 : answer.status);
			return;
		}
		outcome = decided;
		phase = 'done';
	});

const signInAgain = () =>
	act(async () => {
		if (request === null && code) keepScannedCode(code);
		const { error } = await authClient.signOut();
		if (error) {
			notice = copy.errorGeneric;
			return;
		}
		forgetAccountShell();
		await goto(data.signInHref, { invalidateAll: true });
	});

function onVerified() {
	verified = true;
	if (phase === 'verify' && request) {
		phase = 'review';
		void decide('approve');
	}
}

function startOver() {
	request = null;
	outcome = null;
	notice = null;
	phase = 'enter';
}

onMount(() => {
	const scanned = signInCodeFromFragment(window.location.hash);
	if (window.location.hash) {
		history.replaceState(history.state, '', window.location.pathname + window.location.search);
	}
	if (scanned && !data.account) keepScannedCode(scanned);
	const kept = scanned ?? (data.account ? takeScannedCode() : null);
	if (kept) code = kept;
});

const device = $derived(request ? requesterDevice(request.requesterDevice) : null);
const deviceName = $derived(
	device && (device.browser || device.system)
		? [device.browser, device.system].filter(Boolean).join(' · ')
		: copy.deviceUnknown,
);
const doneText = $derived(
	outcome === 'approved'
		? copy.approved
		: outcome === 'denied'
			? copy.denied
			: outcome === 'daily-limit'
				? copy.dailyLimit
				: copy.gone,
);
</script>

{#snippet verification()}
	<Alert variant="warning" description={phase === 'verify' ? copy.verifyAgain : copy.adminNotice} />
	<div class="actions">
		{#if data.twoFactorEnabled}
			<Button size="md" disabled={busy} onclick={() => (stepUpOpen = true)}>{copy.verifySecondFactor}</Button>
		{/if}
		<Button variant="outline" size="md" disabled={busy} onclick={signInAgain}>{copy.verifySignIn}</Button>
	</div>
{/snippet}

<div class="device-page">
	<Card class="device-card">
		{#snippet header()}
			<h1 class="text-fluid-xl font-bold">{copy.title}</h1>
		{/snippet}
		<div class="stack">
			{#if !data.account}
				<p>{copy.signInFirst}</p>
				<div><Button href={data.signInHref} size="md">{copy.signIn}</Button></div>
			{:else}
				<p class="text-sm text-muted">
					{fillSignInCopy(copy.signedInAs, { name: data.account.name, email: data.account.email })}
				</p>

				{#if notice}
					<Alert variant="error" description={notice} />
				{/if}

				{#if phase === 'enter'}
					<p>{copy.intro}</p>
					{#if !verified}
						{@render verification()}
					{/if}
					<form class="code-form" onsubmit={enterCode}>
						<label class="code-field">
							<span class="text-sm">{copy.codeLabel}</span>
							<Input
								value={code}
								oninput={(event: Event) => (code = typedSignInCode((event.currentTarget as HTMLInputElement).value))}
								class="code-input"
								autocomplete="off"
								autocapitalize="characters"
								spellcheck={false}
								placeholder="BCDF-GHJK"
								maxlength={9}
								required
								disabled={busy}
							/>
						</label>
						<Button type="submit" size="md" disabled={busy || !isCompleteSignInCode(code)}>{copy.continue}</Button>
					</form>
				{:else if (phase === 'review' || phase === 'verify') && request}
					<h2 class="text-fluid-lg font-semibold">{copy.requestHeading}</h2>
					<p><strong>{fillSignInCopy(copy.device, { device: deviceName })}</strong></p>
					<details class="text-sm text-muted">
						<summary>{copy.deviceDetails}</summary>
						<code class="user-agent">{request.requesterDevice}</code>
					</details>
					<p class="text-sm">
						{fillSignInCopy(copy.times, { created: clock(request.createdAt), expires: clock(request.expiresAt) })}
					</p>
					<p>{fillSignInCopy(copy.account, { name: data.account.name, email: data.account.email })}</p>
					<Alert variant="warning" description={copy.warning} />
					{#if phase === 'verify' || (request.needsFreshVerification && !verified)}
						{@render verification()}
					{/if}
					<div class="decision">
						<Button size="lg" class="justify-center" disabled={busy} onclick={() => decide('deny')}>{copy.deny}</Button>
						<Button
							variant="outline"
							size="lg"
							class="justify-center"
							disabled={busy || phase === 'verify'}
							onclick={() => decide('approve')}
						>
							{copy.approve}
						</Button>
					</div>
				{:else if phase === 'done'}
					<Alert variant={outcome === 'approved' ? 'success' : 'info'} description={doneText} />
					<div class="actions">
						{#if outcome === 'approved'}
							<Button href={data.sessionsHref} variant="outline" size="md">{copy.manageSessions}</Button>
						{/if}
						<Button variant="ghost" size="md" onclick={startOver}>{copy.another}</Button>
					</div>
				{/if}
			{/if}
		</div>
	</Card>
</div>

<StepUpDialog bind:open={stepUpOpen} onverified={onVerified} />

<style>
	.device-page {
		display: flex;
		justify-content: center;
		min-height: 100vh;
		padding: var(--spacing-4);
	}

	.device-page :global(.device-card) {
		width: 100%;
		max-width: 32rem;
		align-self: center;
	}

	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.stack p,
	.stack h2 {
		margin: 0;
	}

	.code-form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--spacing-2);
	}

	.code-field {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}

	.code-field :global(.code-input) {
		width: 12ch;
		font-size: var(--text-fluid-lg);
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}

	.user-agent {
		display: block;
		margin-top: var(--spacing-1);
		word-break: break-all;
	}

	.decision {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--spacing-2);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
</style>

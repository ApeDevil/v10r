<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Alert, Card } from '#lib/components/composites/index.ts';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import { Stack } from '#lib/components/layout/index.ts';
import { Badge, Button, Input, ModeChip, Spinner } from '#lib/components/primitives/index.ts';
import {
	crossDeviceCall,
	fillCopy,
	type HybridCapability,
	hybridCapability,
	isCeremonyDismissal,
} from '#lib/showcases/cross-device/cross-device-client.ts';
import {
	type CrossDeviceStateView,
	type DemoSessionOrigin,
	type InitiatorTransferStatus,
	MATCH_CODE_LENGTH,
	nextPollDelay,
	type PasskeyPlacement,
	POLL_LONGEST_MS,
	POLL_MAX_REQUESTS,
	type PollStep,
	type ReceiverClaimStatus,
	type ReceiverTransferStatus,
	type StartedTransferView,
	TRANSFER_FRAGMENT_KEY,
} from '#lib/showcases/cross-device/cross-device-view.ts';
import { getShowcaseCard } from '../showcases';
import SignInCodeSimulation from './_components/SignInCodeSimulation.svelte';

let { data } = $props();
const card = getShowcaseCard('/showcases/cross-device');
const copy = $derived(data.copy);

let view = $state<'loading' | 'desktop' | 'receiver'>('loading');
let demo = $state<CrossDeviceStateView | null>(null);
let capability = $state<HybridCapability>('unknown');
let busy = $state(false);
let notice = $state<{ variant: 'info' | 'success' | 'warning' | 'error'; text: string } | null>(null);

let transfer = $state<StartedTransferView | null>(null);
let transferStatus = $state<InitiatorTransferStatus | null>(null);
let wrongLeft = $state<number | null>(null);
let enteredCode = $state('');

let receiver = $state<ReceiverTransferStatus | null>(null);
let matchCode = $state('');
let receiverOutcome = $state<'open' | 'consent' | 'unavailable' | 'signed-in' | 'declined' | 'failed' | 'closed'>(
	'open',
);
let receiverSessionLive = $state<boolean | null>(null);

let pollTimer: ReturnType<typeof setTimeout> | undefined;
let pollStep: (() => Promise<PollStep>) | null = null;
let pollUntil = 0;
let pollDelay: number | null = null;
let pollCount = 0;
let pollRound = 0;

const ORIGIN_COPY: Record<DemoSessionOrigin, () => string> = {
	'demo-start': () => copy.originStart,
	passkey: () => copy.originPasskey,
	transfer: () => copy.originTransfer,
};
const CLOSED_TRANSFER = new Set(['redeemed', 'cancelled', 'declined', 'mismatched', 'expired']);

function clock(iso: string): string {
	return new Date(iso).toLocaleTimeString(document.documentElement.lang || undefined, {
		hour: '2-digit',
		minute: '2-digit',
	});
}

function failure(status: number) {
	notice = { variant: 'error', text: status === 429 ? copy.errorRate : copy.errorGeneric };
}

function stopPolling() {
	clearTimeout(pollTimer);
	pollTimer = undefined;
	pollStep = null;
	pollRound++;
}

function schedulePoll() {
	clearTimeout(pollTimer);
	pollTimer = undefined;
	if (!pollStep || document.hidden) return;
	if (pollCount >= POLL_MAX_REQUESTS || Date.now() > pollUntil + POLL_LONGEST_MS) return stopPolling();
	pollDelay = nextPollDelay(pollDelay);
	const round = pollRound;
	pollTimer = setTimeout(async () => {
		pollTimer = undefined;
		if (!pollStep || round !== pollRound) return;
		pollCount++;
		const outcome = await pollStep();
		if (round !== pollRound) return;
		if (outcome === 'stop') return stopPolling();
		if (outcome === 'changed') pollDelay = null;
		schedulePoll();
	}, pollDelay);
}

function poll(step: () => Promise<PollStep>, expiresAt: string) {
	stopPolling();
	pollStep = step;
	pollUntil = Date.parse(expiresAt);
	pollDelay = null;
	pollCount = 0;
	schedulePoll();
}

function resumePolling() {
	if (document.hidden || !pollStep || pollTimer) return;
	pollDelay = null;
	schedulePoll();
}

async function refresh() {
	const answer = await crossDeviceCall<CrossDeviceStateView>('/state');
	if (answer.ok) demo = answer.data;
	else failure(answer.status);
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

const startAccount = () =>
	act(async () => {
		const answer = await crossDeviceCall('/account', 'POST');
		if (!answer.ok) return failure(answer.status);
		await refresh();
	});

const signOut = () =>
	act(async () => {
		stopPolling();
		transfer = null;
		transferStatus = null;
		await crossDeviceCall('/account', 'DELETE');
		await refresh();
	});

const savePasskey = (placement: PasskeyPlacement) =>
	act(async () => {
		const options = await crossDeviceCall<{ challengeId: string; options: never }>(
			`/passkeys/registration?placement=${placement}`,
		);
		if (!options.ok) return failure(options.status);
		const { startRegistration } = await import('@simplewebauthn/browser');
		let response: unknown;
		try {
			response = await startRegistration({ optionsJSON: options.data.options });
		} catch (error) {
			notice = isCeremonyDismissal(error)
				? { variant: 'info', text: copy.ceremonyClosed }
				: { variant: 'error', text: copy.errorGeneric };
			return;
		}
		const saved = await crossDeviceCall('/passkeys/registration', 'POST', {
			challengeId: options.data.challengeId,
			response,
		});
		if (!saved.ok) return failure(saved.status);
		notice = { variant: 'success', text: copy.passkeySaved };
		await refresh();
	});

const signInWithPasskey = (placement: PasskeyPlacement | null) =>
	act(async () => {
		const query = placement === 'phone' ? '?placement=phone' : '';
		const options = await crossDeviceCall<{ challengeId: string; options: never }>(`/passkeys/authentication${query}`);
		if (!options.ok) return failure(options.status);
		const { startAuthentication } = await import('@simplewebauthn/browser');
		let response: unknown;
		try {
			response = await startAuthentication({ optionsJSON: options.data.options });
		} catch (error) {
			notice = isCeremonyDismissal(error)
				? { variant: 'info', text: copy.ceremonyClosed }
				: { variant: 'error', text: copy.errorGeneric };
			return;
		}
		const signedIn = await crossDeviceCall<{ authenticatorAttachment: string | null }>(
			'/passkeys/authentication',
			'POST',
			{ challengeId: options.data.challengeId, response },
		);
		if (!signedIn.ok) return failure(signedIn.status);
		notice = {
			variant: 'success',
			text: signedIn.data.authenticatorAttachment === 'cross-platform' ? copy.signedInCross : copy.signedInPasskey,
		};
		await refresh();
	});

async function followTransfer(): Promise<PollStep> {
	if (!transfer) return 'stop';
	const answer = await crossDeviceCall<InitiatorTransferStatus>(`/transfers/${transfer.transferId}`);
	if (!answer.ok) return 'stop';
	const changed = answer.data.stage !== transferStatus?.stage;
	transferStatus = answer.data;
	if (answer.data.stage === 'redeemed') await refresh();
	if (CLOSED_TRANSFER.has(answer.data.stage)) return 'stop';
	return changed ? 'changed' : 'unchanged';
}

const startTransfer = () =>
	act(async () => {
		const answer = await crossDeviceCall<StartedTransferView>('/transfers', 'POST');
		if (!answer.ok) return failure(answer.status);
		transfer = answer.data;
		transferStatus = null;
		wrongLeft = null;
		enteredCode = '';
		poll(followTransfer, answer.data.expiresAt);
	});

const approveCode = (event: SubmitEvent) => {
	event.preventDefault();
	return act(async () => {
		if (!transfer) return;
		const code = enteredCode.replace(/\D/g, '');
		const answer = await crossDeviceCall<{ outcome: string; codesLeft?: number }>(
			`/transfers/${transfer.transferId}`,
			'POST',
			{ code },
		);
		enteredCode = '';
		if (!answer.ok) return failure(answer.status);
		wrongLeft = answer.data.outcome === 'wrong-code' ? (answer.data.codesLeft ?? 0) : null;
		if ((await followTransfer()) !== 'stop') poll(followTransfer, transfer.expiresAt);
		else stopPolling();
	});
};

const cancelTransfer = () =>
	act(async () => {
		if (!transfer) return;
		await crossDeviceCall(`/transfers/${transfer.transferId}`, 'DELETE');
		await followTransfer();
		stopPolling();
	});

const revoke = (sessionId: string) =>
	act(async () => {
		const answer = await crossDeviceCall(`/sessions/${encodeURIComponent(sessionId)}`, 'DELETE');
		if (!answer.ok) return failure(answer.status);
		await refresh();
	});

async function followReceiver(): Promise<PollStep> {
	const answer = await crossDeviceCall<ReceiverTransferStatus>('/receiver');
	if (!answer.ok) {
		receiverOutcome = 'closed';
		return 'stop';
	}
	receiver = answer.data;
	if (answer.data.stage === 'approved') {
		receiverOutcome = 'consent';
		return 'stop';
	}
	if (answer.data.stage !== 'claimed') {
		receiverOutcome = 'closed';
		return 'stop';
	}
	return 'unchanged';
}

async function claim(handle: string) {
	const answer = await crossDeviceCall<ReceiverClaimStatus>('/receiver', 'POST', { handle });
	if (!answer.ok) {
		receiverOutcome = 'unavailable';
		if (answer.status === 429) failure(answer.status);
		return;
	}
	const { matchCode: code, ...status } = answer.data;
	matchCode = code;
	receiver = status;
	poll(followReceiver, status.expiresAt);
}

const decline = () =>
	act(async () => {
		stopPolling();
		await crossDeviceCall('/receiver', 'DELETE');
		matchCode = '';
		receiverOutcome = 'declined';
	});

const acceptOnPhone = () =>
	act(async () => {
		if (!receiver) return;
		const expected = receiver.accountLabel;
		const redeemed = await crossDeviceCall<{ accountLabel: string }>('/receiver/session', 'POST', {
			consent: { account: expected, replacing: receiver.replacing?.sessionId ?? null },
		});
		matchCode = '';
		if (!redeemed.ok || redeemed.data.accountLabel !== expected) {
			receiverOutcome = 'failed';
			return;
		}
		const confirmed = await crossDeviceCall<CrossDeviceStateView>('/state');
		receiverOutcome = confirmed.ok && confirmed.data.account?.label === expected ? 'signed-in' : 'failed';
	});

const checkPhoneSession = () =>
	act(async () => {
		const answer = await crossDeviceCall<CrossDeviceStateView>('/state');
		receiverSessionLive = answer.ok ? answer.data.account !== null : null;
	});

onMount(() => {
	const fragment = new URLSearchParams(window.location.hash.slice(1));
	const handle = fragment.get(TRANSFER_FRAGMENT_KEY);
	if (handle) {
		history.replaceState(history.state, '', window.location.pathname + window.location.search);
		view = 'receiver';
		void claim(handle);
		return;
	}
	view = 'desktop';
	void hybridCapability().then((found) => (capability = found));
	void refresh();
});

function onVisibility() {
	if (document.hidden) {
		clearTimeout(pollTimer);
		pollTimer = undefined;
	} else resumePolling();
}

onDestroy(stopPolling);

const capabilityText = $derived(
	{
		yes: copy.capabilityYes,
		no: copy.capabilityNo,
		unknown: copy.capabilityUnknown,
		none: copy.capabilityNone,
	}[capability],
);
const trySteps = $derived(copy.trySteps.split('|').map((step) => step.trim()));
</script>

<svelte:document onvisibilitychange={onVisibility} />
<svelte:window onpagehide={stopPolling} />

<ShowcaseLayout {card}>
	<Stack gap="6">
		<p class="intro">{copy.intro}</p>

		{#if notice}
			<Alert variant={notice.variant} description={notice.text} />
		{/if}

		{#if view === 'loading'}
			<Spinner size="sm" />
		{:else if view === 'receiver'}
			<Card>
				{#snippet header()}
					<div class="card-head">
						<h2 class="text-fluid-lg font-semibold">{copy.receiverHeading}</h2>
						<ModeChip mode="live" />
					</div>
				{/snippet}
				{#if receiverOutcome === 'unavailable'}
					<p>{copy.receiverUnavailable}</p>
				{:else if receiverOutcome === 'declined'}
					<p>{copy.receiverDeclined}</p>
				{:else if receiverOutcome === 'failed'}
					<Alert variant="warning" description={copy.receiverFailed} />
				{:else if receiverOutcome === 'closed'}
					<p>{copy.receiverClosed}</p>
				{:else if receiverOutcome === 'signed-in' && receiver}
					<Stack gap="3">
						<p>{fillCopy(copy.receiverSignedIn, { label: receiver.accountLabel })}</p>
						<div>
							<Button variant="outline" size="sm" disabled={busy} onclick={checkPhoneSession}>{copy.receiverCheck}</Button>
						</div>
						{#if receiverSessionLive !== null}
							<p role="status">{receiverSessionLive ? copy.receiverSessionLive : copy.receiverSessionEnded}</p>
						{/if}
					</Stack>
				{:else if receiverOutcome === 'consent' && receiver}
					<Stack gap="3">
						<p role="status">{fillCopy(copy.receiverConsent, { label: receiver.accountLabel })}</p>
						{#if receiver.replacing}
							<Alert
								variant="warning"
								description={fillCopy(copy.receiverReplacing, { current: receiver.replacing.accountLabel })}
							/>
						{/if}
						<div class="row">
							<Button size="sm" disabled={busy} onclick={acceptOnPhone}>
								{fillCopy(copy.receiverAccept, { label: receiver.accountLabel })}
							</Button>
							<Button variant="outline" size="sm" disabled={busy} onclick={decline}>{copy.receiverDecline}</Button>
						</div>
					</Stack>
				{:else if receiver}
					<Stack gap="3">
						<p class="code-label">{copy.receiverCode}</p>
						<p class="code" aria-live="polite">{matchCode}</p>
						<p>{fillCopy(copy.receiverInstructions, { label: receiver.accountLabel })}</p>
						<p class="text-sm text-muted">{copy.receiverNeverShare}</p>
						<div>
							<Button variant="outline" size="sm" disabled={busy} onclick={decline}>{copy.receiverDecline}</Button>
						</div>
					</Stack>
				{:else}
					<p role="status">{copy.receiverOpening}</p>
				{/if}
			</Card>
		{:else}
			<Card>
				{#snippet header()}
					<div class="card-head">
						<h2 class="text-fluid-lg font-semibold">{copy.statusHeading}</h2>
						<ModeChip mode="live" />
					</div>
				{/snippet}
				<Stack gap="3">
					{#if demo?.account}
						<p role="status">{fillCopy(copy.statusSignedIn, { label: demo.account.label, time: clock(demo.account.expiresAt) })}</p>
						<div><Button variant="outline" size="sm" disabled={busy} onclick={signOut}>{copy.signOut}</Button></div>
					{:else}
						<p role="status">{copy.statusSignedOut}</p>
						<div><Button size="sm" disabled={busy || !demo} onclick={startAccount}>{copy.startAccount}</Button></div>
					{/if}
					<p class="text-sm text-muted">{copy.difference}</p>
				</Stack>
			</Card>

			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{copy.passkeyHeading}</h2>
				{/snippet}
				<Stack gap="3">
					<p>{copy.passkeyBody}</p>
					<p class="text-sm text-muted">{copy.passkeyPrerequisites}</p>
					{#if demo && !demo.passkeysAvailable}
						<Alert variant="warning" description={copy.passkeysOff} />
					{:else if capability === 'none'}
						<Alert variant="warning" description={copy.capabilityNone} />
					{:else}
						<p class="text-sm">{copy.capabilityLabel} <strong>{capabilityText}</strong></p>
						<div class="row">
							<Button size="sm" disabled={busy || !demo} onclick={() => signInWithPasskey('phone')}>
								<span class="i-lucide-smartphone mr-2" aria-hidden="true"></span>{copy.signinPhone}
							</Button>
							<Button variant="outline" size="sm" disabled={busy || !demo} onclick={() => signInWithPasskey(null)}>
								<span class="i-lucide-key-round mr-2" aria-hidden="true"></span>{copy.signinAny}
							</Button>
						</div>
					{/if}
					<p class="text-sm text-muted">{copy.fallback}</p>

					{#if demo?.account && demo.passkeysAvailable && capability !== 'none'}
						<h3 class="font-semibold">{copy.passkeysHeading}</h3>
						{#if demo.account.passkeys.length === 0}
							<p class="text-sm text-muted">{copy.passkeysNone}</p>
						{:else}
							<ul class="list">
								{#each demo.account.passkeys as passkey (passkey.reference)}
									<li>
										<code>{passkey.reference}…</code>
										<Badge variant="secondary">{passkey.backedUp ? copy.passkeySynced : copy.passkeySingle}</Badge>
										{#if passkey.transports.length > 0}<span class="text-sm text-muted">{passkey.transports.join(', ')}</span>{/if}
									</li>
								{/each}
							</ul>
						{/if}
						<div class="row">
							<Button variant="outline" size="sm" disabled={busy} onclick={() => savePasskey('phone')}>{copy.addPasskeyPhone}</Button>
							<Button variant="outline" size="sm" disabled={busy} onclick={() => savePasskey('this-device')}>{copy.addPasskeyHere}</Button>
						</div>
					{/if}
				</Stack>
			</Card>

			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{copy.transferHeading}</h2>
				{/snippet}
				<Stack gap="3">
					<p>{copy.transferBody}</p>
					{#if !demo?.account}
						<p class="text-sm text-muted">{copy.transferNeedSession}</p>
					{:else if !transfer || (transferStatus && CLOSED_TRANSFER.has(transferStatus.stage))}
						{#if transferStatus?.stage === 'redeemed'}
							<Alert variant="success" description={copy.transferRedeemed} />
						{:else if transferStatus?.stage === 'cancelled'}
							<p role="status">{copy.transferCancelled}</p>
						{:else if transferStatus?.stage === 'declined'}
							<p role="status">{copy.transferDeclined}</p>
						{:else if transferStatus?.stage === 'mismatched'}
							<Alert variant="warning" description={copy.transferMismatched} />
						{:else if transferStatus?.stage === 'expired'}
							<p role="status">{copy.transferExpired}</p>
						{/if}
						<div>
							<Button size="sm" disabled={busy} onclick={startTransfer}>
								<span class="i-lucide-qr-code mr-2" aria-hidden="true"></span>{transfer ? copy.transferAgain : copy.transferStart}
							</Button>
						</div>
					{:else if !transferStatus || transferStatus.stage === 'pending'}
						<figure class="qr" aria-label={copy.transferQrLabel} role="img">{@html transfer.qrSvg}</figure>
						<p>{fillCopy(copy.transferScan, { time: clock(transfer.expiresAt) })}</p>
						<p role="status" class="text-sm text-muted">{copy.transferWaiting}</p>
						<div><Button variant="outline" size="sm" disabled={busy} onclick={cancelTransfer}>{copy.transferCancel}</Button></div>
					{:else if transferStatus.stage === 'claimed'}
						<p role="status">{fillCopy(copy.transferClaimed, { device: transferStatus.receiverHint ?? '' })}</p>
						{#if transferStatus.sameNetwork === false}
							<Alert variant="warning" description={copy.transferOtherNetwork} />
						{/if}
						<p>{copy.transferEnterCode}</p>
						{#if wrongLeft !== null}
							<Alert variant="error" description={fillCopy(copy.transferWrongCode, { left: wrongLeft })} />
						{/if}
						<form class="row code-form" onsubmit={approveCode}>
							<label class="code-field">
								<span class="text-sm">{copy.transferCodeLabel}</span>
								<Input
									bind:value={enteredCode}
									class="code-input"
									inputmode="numeric"
									autocomplete="one-time-code"
									pattern={`[0-9]{${MATCH_CODE_LENGTH}}`}
									maxlength={MATCH_CODE_LENGTH}
									required
									disabled={busy}
								/>
							</label>
							<Button type="submit" size="sm" disabled={busy || enteredCode.length !== MATCH_CODE_LENGTH}>
								{copy.transferApprove}
							</Button>
						</form>
						<div><Button variant="ghost" size="sm" disabled={busy} onclick={cancelTransfer}>{copy.transferCancel}</Button></div>
					{:else if transferStatus.stage === 'approved'}
						<p role="status">{copy.transferApproved}</p>
					{/if}

					{#if demo?.account}
						<h3 class="font-semibold">{copy.sessionsHeading}</h3>
						<ul class="list">
							{#each demo.account.sessions as session (session.id)}
								<li>
									<span>{session.deviceHint}</span>
									<Badge variant="secondary">{ORIGIN_COPY[session.origin]()}</Badge>
									<span class="text-sm text-muted">{clock(session.createdAt)}</span>
									{#if session.current}
										<Badge>{copy.sessionsCurrent}</Badge>
									{:else}
										<Button variant="outline" size="sm" disabled={busy} onclick={() => revoke(session.id)}>{copy.sessionsRevoke}</Button>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</Stack>
			</Card>

			<SignInCodeSimulation {copy} />

			<Card>
				{#snippet header()}
					<h2 class="text-fluid-lg font-semibold">{copy.tryHeading}</h2>
				{/snippet}
				<ol class="steps">
					{#each trySteps as step (step)}
						<li>{step}</li>
					{/each}
				</ol>
			</Card>
		{/if}
	</Stack>
</ShowcaseLayout>

<style>
	.intro {
		margin: 0;
		color: var(--color-muted);
		font-size: var(--text-fluid-sm);
		line-height: 1.6;
	}
	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-3);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.list li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2);
	}
	.steps {
		margin: 0;
		padding-left: var(--spacing-5);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-2);
	}
	.qr {
		margin: 0;
		width: min(240px, 100%);
		padding: var(--spacing-2);
		background: var(--color-scan-surface);
		border-radius: var(--radius-md);
	}
	.qr :global(svg) {
		display: block;
		width: 100%;
		height: auto;
	}
	.code-label {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}
	.code {
		margin: 0;
		font-size: 3.5rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		font-variant-numeric: tabular-nums;
	}
	.code-form {
		align-items: flex-end;
	}
	.code-field {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}
	.code-field :global(.code-input) {
		width: 10ch;
		font-size: var(--text-fluid-lg);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.2em;
	}
</style>

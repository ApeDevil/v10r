<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Alert, Card } from '#lib/components/composites/index.ts';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import { Stack } from '#lib/components/layout/index.ts';
import { Badge, Button, ModeChip, Spinner } from '#lib/components/primitives/index.ts';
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
	type PasskeyPlacement,
	type ReceiverTransferStatus,
	STATUS_POLL_MS,
	type StartedTransferView,
	TRANSFER_FRAGMENT_KEY,
} from '#lib/showcases/cross-device/cross-device-view.ts';
import { getShowcaseCard } from '../showcases';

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

let receiver = $state<ReceiverTransferStatus | null>(null);
let receiverOutcome = $state<'open' | 'unavailable' | 'signed-in' | 'declined' | 'closed'>('open');
let receiverSessionLive = $state<boolean | null>(null);

let pollTimer: ReturnType<typeof setTimeout> | undefined;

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
}

function poll(step: () => Promise<boolean>) {
	stopPolling();
	const tick = async () => {
		if (await step()) pollTimer = setTimeout(tick, STATUS_POLL_MS);
	};
	pollTimer = setTimeout(tick, STATUS_POLL_MS);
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

async function followTransfer(): Promise<boolean> {
	if (!transfer) return false;
	const answer = await crossDeviceCall<InitiatorTransferStatus>(`/transfers/${transfer.transferId}`);
	if (!answer.ok) return false;
	transferStatus = answer.data;
	if (answer.data.stage === 'redeemed') await refresh();
	return !CLOSED_TRANSFER.has(answer.data.stage);
}

const startTransfer = () =>
	act(async () => {
		const answer = await crossDeviceCall<StartedTransferView>('/transfers', 'POST');
		if (!answer.ok) return failure(answer.status);
		transfer = answer.data;
		transferStatus = null;
		wrongLeft = null;
		poll(followTransfer);
	});

const chooseCode = (choice: string) =>
	act(async () => {
		if (!transfer) return;
		const answer = await crossDeviceCall<{ outcome: string; choicesLeft?: number }>(
			`/transfers/${transfer.transferId}`,
			'POST',
			{ choice },
		);
		if (!answer.ok) return failure(answer.status);
		wrongLeft = answer.data.outcome === 'wrong-choice' ? (answer.data.choicesLeft ?? 0) : null;
		await followTransfer();
		poll(followTransfer);
	});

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

async function followReceiver(): Promise<boolean> {
	const answer = await crossDeviceCall<ReceiverTransferStatus>('/receiver');
	if (!answer.ok) {
		receiverOutcome = 'closed';
		return false;
	}
	receiver = answer.data;
	if (answer.data.stage === 'approved') {
		const redeemed = await crossDeviceCall('/receiver/session', 'POST');
		receiverOutcome = redeemed.ok ? 'signed-in' : 'closed';
		return false;
	}
	if (answer.data.stage !== 'claimed') {
		receiverOutcome = 'closed';
		return false;
	}
	return true;
}

async function claim(handle: string) {
	const answer = await crossDeviceCall<ReceiverTransferStatus>('/receiver', 'POST', { handle });
	if (!answer.ok) {
		receiverOutcome = 'unavailable';
		if (answer.status === 429) failure(answer.status);
		return;
	}
	receiver = answer.data;
	poll(followReceiver);
}

const decline = () =>
	act(async () => {
		stopPolling();
		await crossDeviceCall('/receiver', 'DELETE');
		receiverOutcome = 'declined';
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
				{:else if receiver}
					<Stack gap="3">
						<p class="code-label">{copy.receiverCode}</p>
						<p class="code" aria-live="polite">{receiver.matchCode}</p>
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
						<p>{copy.transferPick}</p>
						{#if wrongLeft !== null}
							<Alert variant="error" description={fillCopy(copy.transferWrong, { left: wrongLeft })} />
						{/if}
						<div class="row" role="group" aria-label={copy.transferPick}>
							{#each transferStatus.choices ?? [] as choice (choice)}
								<Button
									variant="outline"
									size="lg"
									disabled={busy}
									aria-label={fillCopy(copy.transferChoice, { code: choice })}
									onclick={() => chooseCode(choice)}
								>
									<span class="choice">{choice}</span>
								</Button>
							{/each}
						</div>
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
	.choice {
		font-size: var(--text-fluid-lg);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		min-width: 3ch;
	}
</style>

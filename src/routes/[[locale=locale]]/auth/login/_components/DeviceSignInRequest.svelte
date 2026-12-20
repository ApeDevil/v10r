<script lang="ts">
import { onDestroy } from 'svelte';
import { Alert } from '#lib/components/composites/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { continueAfterSignIn } from '#lib/continue-after-sign-in.ts';
import {
	deviceSignInCall,
	FINAL_REQUESTER_STAGES,
	fillSignInCopy,
	redemptionOutcome,
} from '#lib/device-sign-in/device-sign-in-client.ts';
import { type StatusCheckStep, statusChecks } from '#lib/device-sign-in/device-sign-in-poll.ts';
import type {
	DeviceSignInRedemptionWire,
	DeviceSignInStatusWire,
	StartedDeviceSignInWire,
} from '#lib/device-sign-in/device-sign-in-wire.ts';
import { refreshAll } from '$app/navigation';
import type { DeviceSignInRequestCopy } from '../../device-sign-in-copy.ts';

interface Props {
	copy: DeviceSignInRequestCopy;
	approvalPage: string;
	returnTo: string;
}

let { copy, approvalPage, returnTo }: Props = $props();

type Phase = 'idle' | 'open' | 'approved' | 'retry' | 'closed';

let phase = $state<Phase>('idle');
let started = $state<StartedDeviceSignInWire | null>(null);
let status = $state<DeviceSignInStatusWire | null>(null);
let closing = $state<{ variant: 'info' | 'warning' | 'error'; text: string } | null>(null);
let notice = $state<string | null>(null);
let stopped = $state(false);
let busy = $state(false);

const checks = statusChecks(() => {
	if (started && Date.now() >= Date.parse(started.expiresAt)) close('info', copy.expired);
	else stopped = true;
});

function clock(iso: string): string {
	return new Date(iso).toLocaleTimeString(document.documentElement.lang || undefined, {
		hour: '2-digit',
		minute: '2-digit',
	});
}

function close(variant: 'info' | 'warning' | 'error', text: string) {
	checks.stop();
	stopped = false;
	phase = 'closed';
	closing = { variant, text };
}

function failureText(status: number): string {
	if (status === 429) return copy.errorRate;
	if (status === 503) return copy.busy;
	return copy.errorGeneric;
}

function apply(next: DeviceSignInStatusWire) {
	status = next;
	if (next.stage === 'approved') {
		checks.stop();
		phase = 'approved';
	} else if (next.stage === 'denied') close('warning', copy.denied);
	else if (next.stage === 'cancelled') close('info', copy.cancelled);
	else if (next.stage === 'expired' || next.stage === 'redeemed') close('info', copy.expired);
}

async function follow(): Promise<StatusCheckStep> {
	const answer = await deviceSignInCall<DeviceSignInStatusWire>('');
	if (!answer.ok) {
		if (answer.status === 429 || answer.status === 0) return 'unchanged';
		close('info', answer.status === 404 ? copy.expired : copy.errorGeneric);
		return 'stop';
	}
	const changed = answer.data.stage !== status?.stage;
	apply(answer.data);
	if (FINAL_REQUESTER_STAGES.has(answer.data.stage)) return 'stop';
	return changed ? 'changed' : 'unchanged';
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

const start = () =>
	act(async () => {
		checks.stop();
		const answer = await deviceSignInCall<StartedDeviceSignInWire>('', 'POST');
		if (!answer.ok) {
			notice = failureText(answer.status);
			return;
		}
		started = answer.data;
		status = null;
		closing = null;
		stopped = false;
		phase = 'open';
		checks.follow(follow, answer.data.expiresAt);
	});

const checkAgain = () =>
	act(async () => {
		if (!started) return;
		stopped = false;
		if ((await follow()) !== 'stop') checks.follow(follow, started.expiresAt);
	});

const cancel = () =>
	act(async () => {
		checks.stop();
		await deviceSignInCall('', 'DELETE');
		close('info', copy.cancelled);
	});

const redeem = () =>
	act(async () => {
		const answer = await deviceSignInCall<DeviceSignInRedemptionWire>('/session', 'POST');
		const outcome = redemptionOutcome(answer);
		if (outcome === 'signed-in') {
			await refreshAll();
			continueAfterSignIn(returnTo);
			return;
		}
		if (outcome === 'retry') {
			phase = 'retry';
			notice = answer.ok || answer.status !== 429 ? null : copy.errorRate;
			return;
		}
		close(outcome === 'refused' ? 'error' : 'info', outcome === 'refused' ? copy.refused : copy.expired);
	});

function onVisibility() {
	if (document.hidden) checks.pause();
	else checks.resume();
}

onDestroy(checks.stop);

const account = $derived(status?.approvingAccount ?? null);
</script>

<svelte:document onvisibilitychange={onVisibility} />
<svelte:window onpagehide={checks.stop} />

<section class="device-sign-in" aria-labelledby="device-sign-in-heading">
	<h2 id="device-sign-in-heading" class="text-base font-semibold text-fg">{copy.heading}</h2>

	{#if notice}
		<Alert variant="error" description={notice} />
	{/if}

	{#if phase === 'idle' || phase === 'closed'}
		{#if closing}
			<Alert variant={closing.variant} description={closing.text} />
		{:else}
			<p class="text-sm text-muted">{copy.body}</p>
		{/if}
		<Button variant="outline" size="lg" class="w-full justify-center" disabled={busy} onclick={start}>
			<span class="i-lucide-qr-code text-xl mr-3" aria-hidden="true"></span>
			{phase === 'closed' ? copy.again : copy.start}
		</Button>
	{:else if phase === 'open' && started}
		<p class="code-label text-sm">{copy.codeLabel}</p>
		<p class="code" data-testid="device-sign-in-code">{started.code}</p>
		<p class="text-sm">{fillSignInCopy(copy.instructions, { address: approvalPage })}</p>
		<figure class="qr" role="img" aria-label={copy.qrLabel}>{@html started.qrSvg}</figure>
		<p class="text-sm text-muted">{fillSignInCopy(copy.expires, { time: clock(started.expiresAt) })}</p>
		<p class="text-sm text-muted">{copy.neverShare}</p>
		{#if stopped}
			<p role="status" class="text-sm">{copy.stopped}</p>
			<Button variant="outline" size="sm" disabled={busy} onclick={checkAgain}>{copy.check}</Button>
		{:else}
			<p role="status" class="text-sm">{status?.stage === 'claimed' ? copy.claimed : copy.waiting}</p>
		{/if}
		<Button variant="ghost" size="sm" disabled={busy} onclick={cancel}>{copy.cancel}</Button>
	{:else if (phase === 'approved' || phase === 'retry') && account}
		<p role="status">{fillSignInCopy(copy.approved, { name: account.name, email: account.email })}</p>
		{#if phase === 'retry'}
			<Alert variant="warning" description={copy.retryNote} />
		{/if}
		<div class="actions">
			<Button size="md" disabled={busy} onclick={redeem}>
				{phase === 'retry' ? copy.retry : fillSignInCopy(copy.continueAs, { name: account.name })}
			</Button>
			<Button variant="outline" size="md" disabled={busy} onclick={cancel}>{copy.notMe}</Button>
		</div>
	{/if}
</section>

<style>
	.device-sign-in {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
	}

	.device-sign-in h2,
	.device-sign-in p {
		margin: 0;
	}

	.code-label {
		color: var(--color-muted);
	}

	.code {
		font-size: 1.75rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-align: center;
		color: var(--color-fg);
	}

	.qr {
		align-self: center;
		width: 12rem;
		margin: 0;
		padding: var(--spacing-2);
		background: var(--color-scan-surface);
		border-radius: var(--radius-md);
	}

	.qr :global(svg) {
		display: block;
		width: 100%;
		height: auto;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
</style>

<script lang="ts">
import { tick } from 'svelte';
import { accountSetup, type SetupChannel } from '#lib/account-setup/account-setup.ts';
import AccountSetupCard from '#lib/components/account/AccountSetupCard.svelte';
import RecoveryCodes from '#lib/components/account/RecoveryCodes.svelte';
import type WayInProofDialogs from '#lib/components/account/WayInProof.svelte';
import { Button } from '#lib/components/primitives/index.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { SubmitFunction } from '$app/forms';
import { enhance } from '$app/forms';
import { refreshAll } from '$app/navigation';
import type { PageProps } from '../$types';

let { offer, linkError }: { offer: NonNullable<PageProps['data']['accountSetup']>; linkError: string | null } =
	$props();

const OVERVIEW = '/account/overview';
const copy = $derived(offer.copy);
const setup = $derived(accountSetup(offer.holdings));

const DISCORD_LINK_ERRORS: Record<string, () => string> = {
	discord_denied: m.account_notifications_discord_denied_toast,
	discord_account_taken: m.account_notifications_discord_account_taken_toast,
	discord_already_linked: m.account_notifications_discord_already_linked_toast,
};

let busy = $state(false);
let moveProblem = $state<string | null>(null);
let pushProblem = $state<'denied' | 'unsupported' | null>(null);
let telegramChat = $state<string | null>(null);
let telegramPending = $state(false);
let freshCodes = $state<string[] | null>(null);
let WayInProof = $state<typeof WayInProofDialogs>();
let proof = $state<WayInProofDialogs>();

let linkErrorCurrent = $state(true);

const problem = $derived(
	moveProblem ?? (linkError && linkErrorCurrent ? (DISCORD_LINK_ERRORS[linkError]?.() ?? null) : null),
);

function startMove() {
	busy = true;
	moveProblem = null;
	linkErrorCurrent = false;
}

async function during(move: () => Promise<void>) {
	if (busy) return;
	startMove();
	try {
		await move();
	} catch {
		moveProblem = copy.failed;
	} finally {
		busy = false;
	}
}

async function proofDialogs() {
	WayInProof ??= (await import('#lib/components/account/WayInProof.svelte')).default;
	await tick();
	return proof;
}

const addPasskey = () =>
	during(async () => {
		const { addPasskey } = await import('#lib/account-setup/add-passkey.ts');
		const addition = await addPasskey();
		if (addition.status === 'added') await refreshAll();
		if (addition.status !== 'refused') return;
		if ((await proofDialogs())?.settleCode(addition.code, askAgainForPasskey)) return;
		moveProblem = addition.reason === 'too-many' ? copy.tooMany : copy.failed;
	});

function askAgainForPasskey() {
	void addPasskey();
}

const createCodes: SubmitFunction = ({ formElement }) => {
	startMove();
	return async ({ result }) => {
		busy = false;
		if (result.type === 'success' && result.data) {
			freshCodes = result.data.recoveryCodes as string[];
			await refreshAll();
		} else if (!(await proofDialogs())?.askForProof(result, formElement)) {
			moveProblem = result.type === 'failure' && result.data?.problem === 'too-many' ? copy.tooMany : copy.failed;
		}
	};
};

const linkPush = () =>
	during(async () => {
		const { subscribeToPush } = await import('#lib/pwa/push.ts');
		const outcome = await subscribeToPush();
		if (outcome === 'subscribed') await refreshAll();
		else if (outcome === 'failed') moveProblem = copy.failed;
		else pushProblem = outcome;
	});

const prepareTelegram = () =>
	during(async () => {
		const answer = await fetch('/api/notifications/telegram/connect', {
			method: 'POST',
			headers: { 'X-Requested-With': 'fetch' },
		});
		if (!answer.ok) {
			moveProblem = answer.status === 429 ? copy.tooMany : copy.failed;
			return;
		}
		telegramChat = (await answer.json()).data.deepLink;
	});

const checkTelegram = () =>
	during(async () => {
		await refreshAll();
		telegramPending = offer.holdings.channels.telegram === 'none';
	});

/** The person comes back from Telegram to this tab, so the page looks for the link then instead of asking on a timer. */
function backFromTelegram() {
	if (telegramChat && document.visibilityState === 'visible' && offer.holdings.channels.telegram === 'none') {
		void refreshAll();
	}
}

const sendTest: SubmitFunction = () => {
	startMove();
	return async ({ result }) => {
		busy = false;
		if (result.type === 'failure') moveProblem = result.status === 429 ? copy.tooMany : copy.failed;
		else if (result.type === 'error' || (result.type === 'success' && result.data?.test === 'unanswered')) {
			moveProblem = copy.failed;
		}
		await refreshAll();
	};
};
</script>

<svelte:document onvisibilitychange={backFromTelegram} />

{#snippet codesForm()}
	<form method="POST" action="{localizeHref('/account/security')}?/createRecoveryCodes" use:enhance={createCodes}>
		<Button type="submit" icon="i-lucide-life-buoy" disabled={busy}>{copy.codesAction}</Button>
	</form>
{/snippet}

{#snippet shownCodes()}
	{#if freshCodes}
		<RecoveryCodes copy={offer.words} codes={freshCodes} onsaved={() => (freshCodes = null)} />
	{/if}
{/snippet}

{#snippet testForm(channel: SetupChannel)}
	<form method="POST" action="?/sendTest" use:enhance={sendTest}>
		<input type="hidden" name="channel" value={channel} />
		<Button type="submit" size="sm" variant="outline" icon="i-lucide-send" disabled={busy}>{copy.channelTest}</Button>
	</form>
{/snippet}

{#snippet dismissForm()}
	<form method="POST" action="?/dismissSetup" use:enhance>
		<Button type="submit" size="sm" variant="ghost" icon="i-lucide-eye-off">{copy.dismiss}</Button>
	</form>
{/snippet}

<AccountSetupCard
	{copy}
	{setup}
	channels={offer.holdings.channels}
	recoveryCodesLeft={offer.holdings.recoveryCodesLeft}
	{problem}
	{pushProblem}
	{telegramPending}
	{busy}
	onpasskey={addPasskey}
	onpush={linkPush}
	onpreparetelegram={prepareTelegram}
	oncheck={checkTelegram}
	telegramChat={telegramChat ? { href: telegramChat, target: '_blank', rel: 'noopener' } : null}
	discordServer={offer.discordInvitation ? { href: offer.discordInvitation, target: '_blank', rel: 'noopener' } : null}
	discordLink={{ href: '/api/notifications/discord/authorize?from=setup' }}
	createCodes={codesForm}
	codes={freshCodes ? shownCodes : undefined}
	sendTest={testForm}
	dismiss={dismissForm}
/>

{#if WayInProof}
	<WayInProof
		bind:this={proof}
		copy={offer.words}
		hasPasskey={(offer.holdings.passkeys ?? 0) > 0}
		providers={offer.providers}
		askedFrom={OVERVIEW}
	/>
{/if}

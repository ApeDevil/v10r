<script lang="ts">
import { accountSetup, type SetupChannel } from '#lib/account-setup/account-setup.ts';
import AccountSetupCard from '#lib/components/account/AccountSetupCard.svelte';
import Card from '#lib/components/composites/card/Card.svelte';
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import {
	newPretendAccount,
	PRETEND_CODES,
	type PretendMove,
	possibleMishaps,
	pretend,
	pretendMessage,
} from '#lib/showcases/account-setup/pretend-account.ts';

let { data } = $props();
const words = $derived(data.copy.words);

let account = $state.raw(newPretendAccount());
let telegramPrepared = $state(false);
let telegramPending = $state(false);
let showCodes = $state(false);
let dismissed = $state(false);

const mishaps = $derived(possibleMishaps(account));
const MISHAPS: Partial<Record<PretendMove, { word: keyof typeof words; icon: string }>> = {
	'lose-passkey': { word: 'losePasskey', icon: 'i-lucide-fingerprint' },
	'use-up-codes': { word: 'useUpCodes', icon: 'i-lucide-life-buoy' },
	'block-bot': { word: 'blockBot', icon: 'i-lucide-ban' },
	'unblock-bot': { word: 'unblockBot', icon: 'i-lucide-check' },
	'leave-discord': { word: 'leaveDiscord', icon: 'i-lucide-log-out' },
};

const act = (move: PretendMove) => () => {
	account = pretend(account, move);
	if (move === 'use-up-codes') showCodes = false;
};

function createPretendCodes() {
	act('create-codes')();
	showCodes = true;
}

function checkBot() {
	telegramPending = !account.startedBot;
	act('check-bot')();
}

function restart() {
	account = newPretendAccount();
	telegramPrepared = telegramPending = showCodes = dismissed = false;
}
</script>

{#snippet createCodes()}
	<Button icon="i-lucide-life-buoy" onclick={createPretendCodes}>{data.copy.setup.codesAction}</Button>
{/snippet}

{#snippet codes()}
	<p>{words.pretendCodes}</p>
	<ul class="codes">
		{#each PRETEND_CODES as code (code)}<li><code>{code}</code></li>{/each}
	</ul>
{/snippet}

{#snippet sendTest(channel: SetupChannel)}
	<Button size="sm" variant="outline" icon="i-lucide-send" onclick={() => (account = pretendMessage(account, channel))}>
		{data.copy.setup.channelTest}
	</Button>
{/snippet}

{#snippet dismiss()}
	<Button size="sm" variant="ghost" icon="i-lucide-eye-off" onclick={() => (dismissed = true)}>
		{data.copy.setup.dismiss}
	</Button>
{/snippet}

<ShowcaseLayout>
	<div class="page">
		<p class="lede">{words.lede}</p>

		<section class="part" aria-labelledby="play">
			<h2 id="play">{words.playHeading}</h2>
			{#if dismissed}
				<div>
					<Button size="sm" variant="ghost" icon="i-lucide-eye" onclick={() => (dismissed = false)}>
						{data.copy.setup.resume}
					</Button>
				</div>
			{:else}
				<AccountSetupCard
					copy={data.copy.setup}
					setup={accountSetup(account.holdings)}
					channels={account.holdings.channels}
					recoveryCodesLeft={account.holdings.recoveryCodesLeft}
					{telegramPending}
					onpasskey={act('add-passkey')}
					onpush={act('allow-push')}
					onpreparetelegram={() => (telegramPrepared = true)}
					oncheck={checkBot}
					telegramChat={telegramPrepared ? { onclick: act('start-bot') } : null}
					discordServer={{ onclick: act('join-discord') }}
					discordLink={{ onclick: act('link-discord') }}
					{createCodes}
					codes={showCodes ? codes : undefined}
					{sendTest}
					{dismiss}
				/>
			{/if}
			<div role="status">
				{#if account.arrivedOn}
					<Card>
						<div class="arrived" data-arrived={account.arrivedOn}>
							<p class="lede">{words.arrivedHeading}</p>
							<p><strong>{words.arrivedSubject}</strong></p>
							<p>{words.arrivedBody}</p>
						</div>
					</Card>
				{/if}
			</div>
		</section>

		<section class="part" aria-labelledby="mishaps">
			<h2 id="mishaps">{words.mishapHeading}</h2>
			<p>{mishaps.length > 0 ? words.mishapBody : words.mishapNone}</p>
			<div class="moves">
				{#each mishaps as move (move)}
					{@const mishap = MISHAPS[move]}
					{#if mishap}
						<Button variant="outline" icon={mishap.icon} onclick={act(move)}>{words[mishap.word]}</Button>
					{/if}
				{/each}
				<Button variant="ghost" icon="i-lucide-rotate-ccw" onclick={restart}>{words.restart}</Button>
			</div>
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page,
	.part {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--spacing-4);
	}

	.page {
		gap: var(--spacing-8);
	}

	p {
		margin: 0;
	}

	.lede {
		color: var(--color-muted);
	}

	.arrived {
		display: grid;
		gap: var(--spacing-2);
	}

	.moves,
	.codes {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-4);
	}

	.codes {
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>

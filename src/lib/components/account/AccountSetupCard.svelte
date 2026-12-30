<script lang="ts">
import type { Snippet } from 'svelte';
import type { AccountSetup, ChannelReach, SetupChannel, SetupStepId } from '#lib/account-setup/account-setup.ts';
import type { SetupCopy } from '#lib/account-setup/setup-copy.ts';
import Card from '#lib/components/composites/card/Card.svelte';
import Button from '#lib/components/primitives/button/Button.svelte';
import { fillSignInCopy } from '#lib/device-sign-in/device-sign-in-client.ts';
import SetupRing from './SetupRing.svelte';

/** A place to go, or what a pretend account does instead. */
export type Move = { href: string; target?: '_blank'; rel?: string } | { onclick: () => void };

interface Props {
	copy: SetupCopy;
	setup: AccountSetup;
	channels: Partial<Record<SetupChannel, ChannelReach>>;
	recoveryCodesLeft: number;
	/** What just went wrong, in words. */
	problem?: string | null;
	pushProblem?: 'denied' | 'unsupported' | null;
	telegramPending?: boolean;
	busy?: boolean;
	onpasskey: () => void;
	onpush: () => void;
	onpreparetelegram: () => void;
	oncheck: () => void;
	telegramChat: Move | null;
	discordServer: Move | null;
	discordLink: Move;
	createCodes: Snippet;
	/** The codes while they are on show. The step that made them stays open as long. */
	codes?: Snippet;
	sendTest: Snippet<[SetupChannel]>;
	dismiss: Snippet;
}

let {
	copy,
	setup,
	channels,
	recoveryCodesLeft,
	problem = null,
	pushProblem = null,
	telegramPending = false,
	busy = false,
	onpasskey,
	onpush,
	onpreparetelegram,
	oncheck,
	telegramChat,
	discordServer,
	discordLink,
	createCodes,
	codes,
	sendTest,
	dismiss,
}: Props = $props();

const CHANNEL_NAMES = $derived<Record<SetupChannel, string>>({
	push: copy.pushName,
	telegram: 'Telegram',
	discord: 'Discord',
});
const CHANNEL_ICONS = { push: 'i-lucide-bell-ring', telegram: 'i-lucide-send', discord: 'i-lucide-message-circle' };
const STATE_ICONS = {
	open: 'i-lucide-circle',
	waiting: 'i-lucide-clock',
	failed: 'i-lucide-alert-circle',
	done: 'i-lucide-check',
};

const STEPS = $derived<Record<SetupStepId, { title: string; why: string; next: string; never: string; done: string }>>({
	passkey: {
		title: copy.passkeyTitle,
		why: copy.passkeyWhy,
		next: copy.passkeyNext,
		never: copy.passkeyNever,
		done: copy.passkeyDone,
	},
	'recovery-codes': {
		title: copy.codesTitle,
		why: copy.codesWhy,
		next: copy.codesNext,
		never: copy.codesNever,
		done: fillSignInCopy(copy.codesDone, { count: String(recoveryCodesLeft) }),
	},
	channel: {
		title: copy.channelTitle,
		why: copy.channelWhy,
		next: copy.channelNext,
		never: copy.channelNever,
		done: fillSignInCopy(copy.channelDone, {
			channels: linkedChannels()
				.filter(([, reach]) => reach === 'reached')
				.map(([channel]) => CHANNEL_NAMES[channel])
				.join(', '),
		}),
	},
});

const stateText = $derived({
	open: copy.stateOpen,
	waiting: copy.stateWaiting,
	failed: copy.stateFailed,
	done: copy.stateDone,
});
const current = $derived(setup.steps.find(({ state }) => state !== 'done')?.id);
/** What the person opened or closed themselves, which outlasts every refresh of the account. */
let chosen = $state<Partial<Record<SetupStepId, boolean>>>({});
const isOpen = (id: SetupStepId) => chosen[id] ?? (id === current || (id === 'recovery-codes' && !!codes));

const progress = $derived(fillSignInCopy(copy.progress, { done: String(setup.done), total: String(setup.total) }));

function linkedChannels() {
	return Object.entries(channels) as [SetupChannel, ChannelReach][];
}
</script>

{#snippet move(where: Move, label: string, icon: string)}
	<Button size="sm" variant="outline" {icon} {...where}>{label}</Button>
{/snippet}

{#snippet channelMoves(channel: SetupChannel, reach: ChannelReach)}
	{#if channel === 'push'}
		<p>{copy.pushBody}</p>
		{#if reach === 'none' && pushProblem}
			<p role="status">{pushProblem === 'denied' ? copy.pushDenied : copy.pushUnsupported}</p>
		{:else if reach === 'none'}
			<Button size="sm" variant="outline" icon="i-lucide-bell-ring" disabled={busy} onclick={onpush}>{copy.pushLink}</Button>
		{/if}
	{:else if channel === 'telegram'}
		{#if reach === 'none'}
			<p>{copy.telegramBody}</p>
			<div class="moves">
				{#if telegramChat}
					{@render move(telegramChat, copy.telegramOpen, 'i-lucide-send')}
					<Button size="sm" variant="ghost" icon="i-lucide-check" disabled={busy} onclick={oncheck}>
						{copy.telegramCheck}
					</Button>
				{:else}
					<Button size="sm" variant="outline" icon="i-lucide-link" disabled={busy} onclick={onpreparetelegram}>
						{copy.telegramLink}
					</Button>
				{/if}
			</div>
			{#if telegramPending}<p role="status">{copy.telegramPending}</p>{/if}
		{/if}
	{:else if reach === 'none'}
		<p>{copy.discordBody}</p>
		<div class="moves">
			{#if discordServer}{@render move(discordServer, copy.discordJoin, 'i-lucide-door-open')}{/if}
			{@render move(discordLink, copy.discordLink, 'i-lucide-link')}
		</div>
	{/if}
	{#if reach === 'refused'}
		<p class="refused">{channel === 'discord' ? copy.discordRefused : copy.telegramRefused}</p>
		{#if channel === 'discord' && discordServer}
			{@render move(discordServer, copy.discordJoin, 'i-lucide-door-open')}
		{/if}
	{:else if reach === 'waiting'}
		<p>{fillSignInCopy(copy.channelWaiting, { channel: CHANNEL_NAMES[channel] })}</p>
	{/if}
	{#if reach === 'refused' || reach === 'waiting'}
		{@render sendTest(channel)}
	{/if}
{/snippet}

<Card>
	<div class="setup" data-account-setup={setup.complete ? 'complete' : 'open'}>
		<header>
			<SetupRing done={setup.done} total={setup.total} />
			<div class="head">
				<h2 class="text-fluid-lg font-semibold">{setup.complete ? copy.badge : copy.title}</h2>
				<p>{setup.complete ? copy.complete : copy.intro}</p>
				<p class="progress" role="status">{progress}</p>
				{@render dismiss()}
			</div>
		</header>

		{#if problem}
			<p class="refused" role="alert">{problem}</p>
		{/if}

		<ol>
			{#each setup.steps as { id, state } (id)}
				{@const step = STEPS[id]}
				<li data-step={id} data-state={state}>
					<details open={isOpen(id)}>
						<summary
							onclick={(event) => {
								event.preventDefault();
								chosen[id] = !event.currentTarget.closest('details')?.open;
							}}
						>
							<span class="{STATE_ICONS[state]} state-icon" aria-hidden="true"></span>
							<span class="title">{step.title}</span>
							<span class="state">{stateText[state]}</span>
						</summary>
						<div class="body">
							{#if state === 'done'}<p>{step.done}</p>{/if}
							{#if id === 'recovery-codes'}{@render codes?.()}{/if}
							<dl>
								<dt>{copy.why}</dt>
								<dd>{step.why}</dd>
								{#if state !== 'done'}
									<dt>{copy.next}</dt>
									<dd>{step.next}</dd>
								{/if}
								<dt>{copy.never}</dt>
								<dd>{step.never}</dd>
							</dl>
							{#if id === 'channel'}
								<ul class="channels">
									{#each linkedChannels() as [channel, reach] (channel)}
										<li data-channel={channel} data-reach={reach}>
											<h3>
												<span class={reach === 'reached' ? STATE_ICONS.done : CHANNEL_ICONS[channel]} aria-hidden="true"></span>
												{CHANNEL_NAMES[channel]}
											</h3>
											{@render channelMoves(channel, reach)}
										</li>
									{/each}
								</ul>
							{:else if state !== 'done' && id === 'passkey'}
								<Button icon="i-lucide-fingerprint" disabled={busy} onclick={onpasskey}>{copy.passkeyAction}</Button>
							{:else if state !== 'done'}
								{@render createCodes()}
							{/if}
						</div>
					</details>
				</li>
			{/each}
		</ol>
	</div>
</Card>

<style>
	.setup,
	.body,
	.channels li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-3);
	}

	.setup {
		align-items: stretch;
		gap: var(--spacing-5);
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-5);
	}

	.head {
		display: flex;
		flex: 1 1 16rem;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--spacing-2);
	}

	p {
		margin: 0;
	}

	.progress {
		font-weight: 600;
	}

	ol,
	ul,
	dl,
	dd {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	ol > li {
		border-top: 1px solid var(--color-border);
	}

	summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-1) var(--spacing-3);
		min-height: 2.75rem;
		padding-block: var(--spacing-2);
		cursor: pointer;
	}

	.title {
		flex: 1 1 12rem;
		font-weight: 600;
	}

	.state {
		color: var(--color-muted);
		font-size: 0.875rem;
	}

	[data-state='done'] .state-icon,
	[data-reach='reached'] h3 {
		color: var(--color-success);
	}

	[data-state='failed'] .state,
	[data-state='failed'] .state-icon,
	.refused {
		color: var(--color-error);
	}

	.body {
		padding-block: var(--spacing-2) var(--spacing-5);
	}

	dt {
		color: var(--color-muted);
		font-size: 0.875rem;
		font-weight: 600;
	}

	dd {
		margin-block-end: var(--spacing-2);
	}

	.channels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
		gap: var(--spacing-4);
		width: 100%;
	}

	.channels li {
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	h3 {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
	}

	.moves {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
	}
</style>

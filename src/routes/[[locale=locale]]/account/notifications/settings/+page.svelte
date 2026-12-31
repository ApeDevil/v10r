<script lang="ts">
import { superForm } from 'sveltekit-superforms';
import { BackLink, Card } from '#lib/components/composites/index.ts';
import { Cluster, Stack } from '#lib/components/layout/index.ts';
import { Badge, Button, Input, RadioGroup, Switch } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getCurrentPushSubscription, pushSupported, subscribeToPush, unsubscribeFromPush } from '#lib/pwa/push.ts';
import { getToast } from '#lib/state/index.ts';
import { goto, invalidateAll } from '$app/navigation';
import { page } from '$app/state';

let { data } = $props();

const toast = getToast();
let connectingTelegram = $state(false);
let telegramDeepLink = $state<string | null>(null);

// Push is per-DEVICE (unlike telegram/discord accounts): state comes from this
// browser's permission + subscription, not from the server load.
let pushStatus = $state<'checking' | 'unsupported' | 'ios-needs-install' | 'denied' | 'off' | 'on'>('checking');
let pushBusy = $state(false);

$effect(() => {
	void refreshPushStatus();
});

async function refreshPushStatus() {
	if (!pushSupported()) {
		// iOS exposes PushManager only inside the installed (home-screen) app —
		// route the user to install first instead of showing a dead toggle.
		const isIos =
			/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
		const standalone =
			window.matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;
		pushStatus = isIos && !standalone ? 'ios-needs-install' : 'unsupported';
		return;
	}
	if (Notification.permission === 'denied') {
		pushStatus = 'denied';
		return;
	}
	pushStatus = (await getCurrentPushSubscription()) ? 'on' : 'off';
}

async function enablePush() {
	pushBusy = true;
	const result = await subscribeToPush();
	pushBusy = false;
	if (result === 'subscribed') {
		pushStatus = 'on';
		toast.success(m.account_notifications_push_enabled_toast());
	} else if (result === 'denied') {
		pushStatus = 'denied';
	} else {
		toast.error(m.account_notifications_push_error());
	}
}

async function disablePush() {
	pushBusy = true;
	await unsubscribeFromPush();
	pushBusy = false;
	pushStatus = 'off';
}

// The settings are switches and a radio group bound to `$form`, none a named native field: the
// whole form posts as JSON (Superforms `dataType: 'json'`), so every setting reaches the action.
const { form, enhance, submitting, message } = superForm(data.form, {
	dataType: 'json',
	resetForm: false,
	onUpdated({ form }) {
		if (form.message) toast.success(form.message);
	},
});

const DISCORD_LINK_ERRORS: Record<string, () => string> = {
	discord_denied: m.account_notifications_discord_denied_toast,
	discord_account_taken: m.account_notifications_discord_account_taken_toast,
	discord_already_linked: m.account_notifications_discord_already_linked_toast,
	discord_unreached: m.account_notifications_discord_unreached_toast,
};

$effect(() => {
	if (data.successMessage === 'discord_connected') {
		toast.success(m.account_notifications_discord_connected_toast());
		goto(page.url.pathname, { replace: true });
	}
	const linkError = data.errorMessage ? DISCORD_LINK_ERRORS[data.errorMessage] : undefined;
	if (linkError) {
		toast.error(linkError());
		goto(page.url.pathname, { replace: true });
	}
});

const MESSAGING_CHANNELS = { telegram: 'Telegram', discord: 'Discord' } as const;
type MessagingChannel = keyof typeof MESSAGING_CHANNELS;

let disconnecting = $state<MessagingChannel | null>(null);

async function disconnect(channel: MessagingChannel) {
	disconnecting = channel;
	const name = { channel: MESSAGING_CHANNELS[channel] };
	try {
		const res = await fetch(`/api/notifications/channels/${channel}`, {
			method: 'DELETE',
			headers: { 'X-Requested-With': 'fetch' },
		});
		if (!res.ok) {
			toast.error(m.account_notifications_channel_disconnect_error(name));
			return;
		}
		await invalidateAll();
		toast.success(m.account_notifications_channel_disconnected_toast(name));
	} catch {
		toast.error(m.account_notifications_channel_disconnect_error(name));
	} finally {
		disconnecting = null;
	}
}

async function connectTelegram() {
	connectingTelegram = true;
	try {
		const res = await fetch('/api/notifications/telegram/connect', {
			method: 'POST',
			headers: { 'X-Requested-With': 'fetch' },
		});
		if (res.ok) {
			const { data } = await res.json();
			telegramDeepLink = data.deepLink;
			window.open(data.deepLink, '_blank');
		} else {
			const { error } = await res.json();
			toast.error(error?.message ?? m.account_notifications_telegram_link_error());
		}
	} catch {
		toast.error(m.account_notifications_telegram_connect_error());
	} finally {
		connectingTelegram = false;
	}
}
</script>

{#snippet securityAlways()}
	<Cluster gap="2">
		<span class="i-lucide-shield-check text-muted" aria-hidden="true"></span>
		<p class="text-fluid-sm text-muted">{m.account_notifications_security_always()}</p>
	</Cluster>
{/snippet}

{#snippet unreached(account: { isActive: boolean } | null)}
	{#if account && !account.isActive}
		<p class="text-fluid-sm">{m.account_notifications_channel_unreached()}</p>
	{/if}
{/snippet}

{#snippet disconnectButton(channel: MessagingChannel)}
	<div>
		<Button
			type="button"
			variant="ghost"
			size="sm"
			icon="i-lucide-unplug"
			onclick={() => disconnect(channel)}
			disabled={disconnecting !== null}
		>
			{m.account_notifications_channel_disconnect({ channel: MESSAGING_CHANNELS[channel] })}
		</Button>
	</div>
{/snippet}

<Stack gap="5">
	<h2 class="text-fluid-lg font-semibold">{m.account_notifications_settings_heading()}</h2>

	<form method="POST" use:enhance>
		<Stack gap="5">
			<Card>
				{#snippet header()}
					<h3 class="text-fluid-base font-semibold">{m.account_notifications_in_app_heading()}</h3>
					<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_in_app_description()}</p>
				{/snippet}
			</Card>

			<Card>
				{#snippet header()}
					<Cluster gap="3">
						<h3 class="text-fluid-base font-semibold">Push</h3>
						{#if pushStatus === 'on'}
							<Badge variant="success">{m.account_notifications_badge_connected()}</Badge>
						{:else if pushStatus === 'denied'}
							<Badge variant="warning">{m.account_notifications_badge_inactive()}</Badge>
						{/if}
					</Cluster>
					<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_push_description()}</p>
				{/snippet}

				{#if pushStatus === 'on'}
					<Stack gap="3">
						<Switch bind:checked={$form.pushMention} label={m.account_notifications_pref_mention()} size="sm" />
						<Switch bind:checked={$form.pushComment} label={m.account_notifications_pref_comment()} size="sm" />
						<Switch bind:checked={$form.pushFollow} label={m.account_notifications_pref_follow()} size="sm" />
						<Switch bind:checked={$form.pushSystem} label={m.account_notifications_pref_system()} size="sm" />
						{@render securityAlways()}
						<div>
							<Button type="button" variant="ghost" size="sm" icon="i-lucide-bell-off" onclick={disablePush} disabled={pushBusy}>
								{m.account_notifications_push_disable()}
							</Button>
						</div>
					</Stack>
				{:else if pushStatus === 'off'}
					<Stack gap="3">
						<div>
							<Button type="button" variant="secondary" icon="i-lucide-bell-ring" onclick={enablePush} disabled={pushBusy}>
								{pushBusy ? m.account_notifications_push_enabling() : m.account_notifications_push_enable()}
							</Button>
						</div>
					</Stack>
				{:else if pushStatus === 'ios-needs-install'}
					<p class="text-fluid-sm text-muted">{m.account_notifications_push_ios_install()}</p>
				{:else if pushStatus === 'denied'}
					<p class="text-fluid-sm text-muted">{m.account_notifications_push_denied()}</p>
				{:else if pushStatus === 'unsupported'}
					<p class="text-fluid-sm text-muted">{m.account_notifications_push_unsupported()}</p>
				{/if}
			</Card>

			<Card>
				{#snippet header()}
					<Cluster gap="3">
						<h3 class="text-fluid-base font-semibold">Telegram</h3>
						{#if data.telegram}
							<Badge variant={data.telegram.isActive ? 'success' : 'warning'}>
								{data.telegram.isActive ? m.account_notifications_badge_connected() : m.account_notifications_badge_inactive()}
							</Badge>
						{/if}
					</Cluster>
					<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_telegram_description()}</p>
					{#if data.telegram?.telegramUsername}
						<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_telegram_connected_as({ username: data.telegram.telegramUsername })}</p>
					{/if}
				{/snippet}

				<Stack gap="3">
					{#if data.telegram?.isActive}
						<Switch bind:checked={$form.telegramMention} label={m.account_notifications_pref_mention()} size="sm" />
						<Switch bind:checked={$form.telegramComment} label={m.account_notifications_pref_comment()} size="sm" />
						<Switch bind:checked={$form.telegramFollow} label={m.account_notifications_pref_follow()} size="sm" />
						<Switch bind:checked={$form.telegramSystem} label={m.account_notifications_pref_system()} size="sm" />
						{@render securityAlways()}
					{:else}
						{@render unreached(data.telegram)}
						<div>
							<Button
								type="button"
								variant="secondary"
								icon="i-lucide-send"
								onclick={connectTelegram}
								disabled={connectingTelegram}
							>
								{connectingTelegram ? m.account_notifications_telegram_generating() : m.account_notifications_telegram_connect()}
							</Button>
						</div>
						{#if telegramDeepLink}
							<p class="text-fluid-xs text-muted">{m.account_notifications_telegram_link_opened()}</p>
						{/if}
					{/if}
					{#if data.telegram}
						{@render disconnectButton('telegram')}
					{/if}
				</Stack>
			</Card>

			<Card>
				{#snippet header()}
					<Cluster gap="3">
						<h3 class="text-fluid-base font-semibold">Discord</h3>
						{#if data.discord}
							<Badge variant={data.discord.isActive ? 'success' : 'warning'}>
								{data.discord.isActive ? m.account_notifications_badge_connected() : m.account_notifications_badge_inactive()}
							</Badge>
						{/if}
					</Cluster>
					<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_discord_description()}</p>
					{#if data.discord?.discordUsername}
						<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_discord_connected_as({ username: data.discord.discordUsername })}</p>
					{/if}
				{/snippet}

				<Stack gap="3">
					{#if data.discord?.isActive}
						<Switch bind:checked={$form.discordMention} label={m.account_notifications_pref_mention()} size="sm" />
						<Switch bind:checked={$form.discordComment} label={m.account_notifications_pref_comment()} size="sm" />
						<Switch bind:checked={$form.discordFollow} label={m.account_notifications_pref_follow()} size="sm" />
						<Switch bind:checked={$form.discordSystem} label={m.account_notifications_pref_system()} size="sm" />
						{@render securityAlways()}
					{:else}
						{@render unreached(data.discord)}
						<div>
							<Button href="/api/notifications/discord/authorize" variant="secondary" icon="i-lucide-message-circle">
								{m.account_notifications_discord_connect()}
							</Button>
						</div>
					{/if}
					{#if data.discord}
						{@render disconnectButton('discord')}
					{/if}
				</Stack>
			</Card>

			<Card>
				{#snippet header()}
					<h3 class="text-fluid-base font-semibold">{m.account_notifications_email_heading()}</h3>
					<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_email_description()}</p>
				{/snippet}

				{#if data.noEmailAddress}
					<p class="text-fluid-sm text-muted">{data.noEmailAddress}</p>
				{:else}
					<Stack gap="3">
						<Switch bind:checked={$form.emailMention} label={m.account_notifications_pref_mention()} size="sm" />
						<Switch bind:checked={$form.emailComment} label={m.account_notifications_pref_comment()} size="sm" />
						<Switch bind:checked={$form.emailFollow} label={m.account_notifications_pref_follow()} size="sm" />
						<Switch bind:checked={$form.emailSystem} label={m.account_notifications_pref_system()} size="sm" />
						<Switch bind:checked={$form.emailSuccess} label={m.account_notifications_pref_success()} size="sm" />
						{@render securityAlways()}
					</Stack>
				{/if}
			</Card>

			<Card>
				{#snippet header()}
					<h3 class="text-fluid-base font-semibold">{m.account_notifications_digest_heading()}</h3>
					<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_digest_description()}</p>
				{/snippet}

				<RadioGroup
					aria-label={m.account_notifications_digest_heading()}
					options={[
						{ value: 'instant', label: m.account_notifications_digest_instant() },
						{ value: 'daily', label: m.account_notifications_digest_daily() },
						{ value: 'weekly', label: m.account_notifications_digest_weekly() },
						{ value: 'never', label: m.account_notifications_digest_never() },
					]}
					bind:value={() => $form.digestFrequency, (v) => { $form.digestFrequency = v as typeof $form.digestFrequency; }}
				/>
			</Card>

			<Card>
				{#snippet header()}
					<h3 class="text-fluid-base font-semibold">{m.account_notifications_quiet_hours_heading()}</h3>
					<p class="text-fluid-sm text-muted mt-1">{m.account_notifications_quiet_hours_description()}</p>
				{/snippet}

				<Cluster gap="5">
					<label class="time-field">
						<span class="text-fluid-sm">{m.account_notifications_quiet_start()}</span>
						<Input type="time" name="quietStart" bind:value={$form.quietStart} />
					</label>
					<label class="time-field">
						<span class="text-fluid-sm">{m.account_notifications_quiet_end()}</span>
						<Input type="time" name="quietEnd" bind:value={$form.quietEnd} />
					</label>
				</Cluster>
			</Card>

			<Cluster justify="end">
				<Button type="submit" icon="i-lucide-save" disabled={$submitting}>
					{$submitting ? m.account_notifications_save_saving() : m.account_notifications_save()}
				</Button>
			</Cluster>
		</Stack>
	</form>

	<BackLink href="/account/notifications" label={m.nav_notifications()} />
</Stack>

<style>
	.time-field {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
	}
</style>

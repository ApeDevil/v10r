import type { SetupChannel } from '#lib/account-setup/account-setup.ts';
import {
	BETTER_AUTH_URL,
	DISCORD_BOT_TOKEN,
	DISCORD_CLIENT_ID,
	DISCORD_CLIENT_SECRET,
	DISCORD_INVITE_URL,
	TELEGRAM_BOT_TOKEN,
	TELEGRAM_BOT_USERNAME,
	TELEGRAM_WEBHOOK_SECRET,
	VAPID_PRIVATE_KEY,
	VAPID_PUBLIC_KEY,
	VAPID_SUBJECT,
} from '$app/env/private';
import { resolveVapidSubject } from './channels/web-push';

const INVITATION_HOSTS = new Set(['discord.gg', 'discord.com']);

/** The way onto the server that the bot shares with people, or null when none is set. */
export function discordInvitation(): string | null {
	const invitation = URL.parse(DISCORD_INVITE_URL ?? '');
	return invitation?.protocol === 'https:' && INVITATION_HOSTS.has(invitation.host) ? invitation.href : null;
}

/** The channels that a person can link and be reached on with the settings of this deployment. */
export function offeredChannels(): SetupChannel[] {
	const offered: Record<SetupChannel, boolean> = {
		push: !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && resolveVapidSubject(VAPID_SUBJECT, BETTER_AUTH_URL)),
		telegram: !!(TELEGRAM_BOT_TOKEN && TELEGRAM_BOT_USERNAME && TELEGRAM_WEBHOOK_SECRET),
		discord: !!(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET && DISCORD_BOT_TOKEN && discordInvitation()),
	};
	return (Object.keys(offered) as SetupChannel[]).filter((channel) => offered[channel]);
}

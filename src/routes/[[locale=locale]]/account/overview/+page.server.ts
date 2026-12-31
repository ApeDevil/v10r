import { fail } from '@sveltejs/kit';
import { type AccountHoldings, SETUP_CHANNELS } from '#lib/account-setup/account-setup.ts';
import { setupCopy } from '#lib/account-setup/setup-copy.ts';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { accountRecoveryCodeSummary } from '#lib/server/auth/account-recovery-codes.ts';
import { passkeysEnabled } from '#lib/server/auth/index.ts';
import { waysBesidesEmail } from '#lib/server/auth/ways-in.ts';
import { getNotifications } from '#lib/server/db/notifications/queries.ts';
import { getPreferences, updatePreferences } from '#lib/server/db/preferences/index.ts';
import {
	countPasskeys,
	getUserSessions,
	isPlaceholderAddress,
	listLinkedProviders,
} from '#lib/server/db/user/index.ts';
import { readCommandFields } from '#lib/server/http/command-form.ts';
import { requireAuth } from '#lib/server/http/guards.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import {
	channelReaches,
	discordInvitation,
	offeredChannels,
	sendChannelTest,
} from '#lib/server/notifications/index.ts';
import { renderNotification } from '#lib/server/notifications/render-message.ts';
import { countUserContent } from '#lib/server/privacy/index.ts';
import { shownAddress } from '#lib/server/shown-address.ts';
import { SIGN_IN_PROVIDERS } from '#lib/sign-in-providers.ts';
import { waysInCopy } from '../security/ways-in-copy.ts';
import type { Actions, PageServerLoad } from './$types';

const RECENT_NOTIFICATIONS = 3;

const testLimiter = createLimiter('rl:notifications:test', 10, '1 h');

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { user, session } = requireAuth(locals, url.pathname);
	setHeaders({ 'Cache-Control': 'no-store, private' });

	const [counts, passkeyCount, sessions, notifications, providers, recoveryCodes, reaches, preferences] =
		await Promise.all([
			countUserContent(user.id),
			passkeysEnabled ? countPasskeys(user.id) : Promise.resolve(0),
			getUserSessions(user.id),
			getNotifications(user.id, RECENT_NOTIFICATIONS, 0),
			listLinkedProviders(user.id),
			accountRecoveryCodeSummary(user.id),
			channelReaches(user.id),
			getPreferences(user.id),
		]);

	const previousSignIn = sessions
		.filter((s) => s.id !== session.id)
		.reduce<Date | null>((latest, s) => (latest && latest > s.createdAt ? latest : s.createdAt), null);

	const offered = offeredChannels();
	const holdings: AccountHoldings = {
		passkeys: passkeysEnabled ? passkeyCount : null,
		recoveryCodesLeft: recoveryCodes.left,
		channels: Object.fromEntries(
			SETUP_CHANNELS.filter((channel) => offered.includes(channel) || reaches[channel] !== 'none').map((channel) => [
				channel,
				reaches[channel],
			]),
		),
	};
	const setupDismissed = !!preferences?.accountSetupDismissedAt;

	const setup = [
		{ id: 'name', label: m.account_overview_setup_name(), done: user.name.trim() !== '', href: '/account/settings' },
		{
			id: 'two-factor',
			label: m.account_overview_setup_two_factor(),
			done: !!user.twoFactorEnabled,
			href: '/account/security',
		},
		...(setupDismissed
			? [
					...(passkeysEnabled
						? [
								{
									id: 'passkey',
									label: m.account_overview_setup_passkey(),
									done: passkeyCount > 0,
									href: '/account/security',
								},
							]
						: []),
					{
						id: 'recovery-codes',
						label: m.account_overview_setup_recovery_codes(),
						done: recoveryCodes.left > 0,
						href: '/account/security',
					},
					{
						id: 'second-way-in',
						label: m.account_overview_setup_second_way_in(),
						done:
							waysBesidesEmail({
								passkeys: passkeyCount,
								providers: providers.length,
								recoveryCodesLeft: recoveryCodes.left,
							}) > 1,
						href: '/account/security',
					},
				]
			: []),
	];

	return {
		title: m.nav_overview(),
		setup,
		accountSetup: setupDismissed
			? null
			: {
					copy: setupCopy(locals.locale),
					words: waysInCopy(locals.locale, !isPlaceholderAddress(user.email)),
					holdings,
					providers: SIGN_IN_PROVIDERS.map(({ id }) => id).filter((id) =>
						providers.some(({ provider }) => provider === id),
					),
					discordInvitation: offered.includes('discord') ? discordInvitation() : null,
				},
		resumeSetup: m.account_setup_resume(),
		linkError: url.searchParams.get('error'),
		counts,
		previousSignIn: previousSignIn?.toISOString() ?? null,
		notifications: notifications.map((n) => ({
			id: n.id,
			title: renderNotification(n.messageKey, n.messageParams, locals.locale),
			createdAt: n.createdAt.toISOString(),
			read: n.readAt !== null,
			href: n.actionUrl ?? `${localizeHref('/account/notifications', { locale: locals.locale })}?n=${n.id}`,
		})),
		advanced: { id: user.id, email: shownAddress(user.email) },
	};
};

export const actions: Actions = {
	sendTest: async ({ request, locals, url }) => {
		const { user } = requireAuth(locals, url.pathname);
		const command = await readCommandFields(request, ['channel']);
		const channel = SETUP_CHANNELS.find((known) => command.ok && known === command.fields.channel);
		if (!channel) return fail(400, { problem: 'unknown-channel' as const });
		if (!(await testLimiter.limit(user.id)).success) return fail(429, { problem: 'too-many' as const });
		return { test: await sendChannelTest(user.id, channel) };
	},

	dismissSetup: async ({ locals, url }) => {
		const { user } = requireAuth(locals, url.pathname);
		await updatePreferences(user.id, { accountSetupDismissedAt: new Date() });
	},

	resumeSetup: async ({ locals, url }) => {
		const { user } = requireAuth(locals, url.pathname);
		await updatePreferences(user.id, { accountSetupDismissedAt: null });
	},
};

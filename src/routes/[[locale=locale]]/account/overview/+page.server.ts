import * as m from '#lib/paraglide/messages.js';
import { accountRecoveryCodeSummary } from '#lib/server/auth/account-recovery-codes.ts';
import { passkeysEnabled } from '#lib/server/auth/index.ts';
import { waysBesidesEmail } from '#lib/server/auth/ways-in.ts';
import { getNotifications } from '#lib/server/db/notifications/queries.ts';
import { countPasskeys, getUserSessions, listLinkedProviders } from '#lib/server/db/user/index.ts';
import { requireAuth } from '#lib/server/http/guards.ts';
import { renderNotification } from '#lib/server/notifications/render-message.ts';
import { countUserContent } from '#lib/server/privacy/index.ts';
import { shownAddress } from '#lib/server/shown-address.ts';
import type { PageServerLoad } from './$types';

const RECENT_NOTIFICATIONS = 3;

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	const { user, session } = requireAuth(locals, url.pathname);
	setHeaders({ 'Cache-Control': 'no-store, private' });

	const [counts, passkeyCount, sessions, notifications, providers, recoveryCodes] = await Promise.all([
		countUserContent(user.id),
		passkeysEnabled ? countPasskeys(user.id) : Promise.resolve(0),
		getUserSessions(user.id),
		getNotifications(user.id, RECENT_NOTIFICATIONS, 0),
		listLinkedProviders(user.id),
		accountRecoveryCodeSummary(user.id),
	]);

	const previousSignIn = sessions
		.filter((s) => s.id !== session.id)
		.reduce<Date | null>((latest, s) => (latest && latest > s.createdAt ? latest : s.createdAt), null);

	const setup = [
		{ id: 'name', label: m.account_overview_setup_name(), done: user.name.trim() !== '', href: '/account/settings' },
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
			id: 'two-factor',
			label: m.account_overview_setup_two_factor(),
			done: !!user.twoFactorEnabled,
			href: '/account/security',
		},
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
	];

	return {
		title: m.nav_overview(),
		setup,
		counts,
		previousSignIn: previousSignIn?.toISOString() ?? null,
		notifications: notifications.map((n) => ({
			id: n.id,
			title: renderNotification(n.messageKey, n.messageParams, locals.locale),
			createdAt: n.createdAt.toISOString(),
			read: n.readAt !== null,
		})),
		advanced: { id: user.id, email: shownAddress(user.email) },
	};
};

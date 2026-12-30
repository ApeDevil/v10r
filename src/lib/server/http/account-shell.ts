import { tc } from '#lib/i18n/translate.ts';
import { getActiveAnnouncements, type ResolvedAnnouncement } from '#lib/server/admin/index.ts';
import { shownAddress } from '../shown-address.ts';
import { isAdmin } from './guards.ts';
import { transcriptionOffered } from './transcription.ts';

/**
 * What the application shell shows of the signed-in account: who is signed in, until when, whether
 * the admin entry appears, and the announcements not yet dismissed. A rendered page carries it in
 * its layout data; a page served as a file asks `GET /api/account/shell` for it in the browser
 * (#lib/state/account-shell.svelte.ts), so no published file ever holds it.
 */
export interface AccountShell {
	session: {
		expiresAt: Date;
		user: { id: string; email: string; name: string; image: string | null };
		transcriptionOffered: boolean;
	} | null;
	isAdmin: boolean;
	announcements: ResolvedAnnouncement[];
}

export async function readAccountShell(
	locals: Pick<App.Locals, 'user' | 'session'>,
	locale: App.Locals['locale'],
): Promise<AccountShell> {
	const { user } = locals;
	const account = renderedAccount(locals);
	if (!user || !account.session) return { session: null, isAdmin: false, announcements: [] };
	const announcements = (await getActiveAnnouncements(user.id)).map((a) => ({
		id: a.id,
		title: tc(a.title, a.titleI18n, locale),
		body: tc(a.body, a.bodyI18n, locale),
		severity: a.severity,
		startsAt: a.startsAt,
		endsAt: a.endsAt,
		createdAt: a.createdAt,
	}));
	return { session: account.session, isAdmin: account.isAdmin, announcements };
}

/**
 * The account of a page that only a signed-in visitor can open, for that page's own layout data.
 * A client navigation keeps the locale layout's data, so a visitor who arrived on a file still
 * holds that file's anonymous shell there; the page states its account and that it is rendered.
 */
export function renderedAccount(
	locals: Pick<App.Locals, 'user' | 'session'>,
): Pick<AccountShell, 'session' | 'isAdmin'> & { staticDelivery: false } {
	const { user, session } = locals;
	if (!user || !session) return { session: null, isAdmin: false, staticDelivery: false };
	return {
		session: {
			expiresAt: session.expiresAt,
			user: { id: user.id, email: shownAddress(user.email), name: user.name, image: user.image ?? null },
			transcriptionOffered: transcriptionOffered(),
		},
		isAdmin: isAdmin(user),
		staticDelivery: false,
	};
}

import { tc } from '#lib/i18n/translate.ts';
import { getActiveAnnouncements } from '#lib/server/admin/announcements.ts';
import { issueConfirmToken } from '#lib/server/analytics/confirm-token.ts';
import { hasConsent } from '#lib/server/analytics/consent.ts';
import { deriveVisitorId } from '#lib/server/analytics/visitor.ts';
import { isAdmin } from '#lib/server/http/guards.ts';
import { parseSidebarWidth, SIDEBAR_WIDTH } from '#lib/state/sidebar-width.ts';
import type { Theme } from '#lib/types/db-enums.ts';
import { building } from '$app/env';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ cookies, locals, depends, request, getClientAddress }) => {
	depends('app:announcements');
	const session =
		locals.session && locals.user
			? {
					expiresAt: locals.session.expiresAt,
					user: {
						id: locals.user.id,
						email: locals.user.email,
						name: locals.user.name,
						image: locals.user.image ?? null,
					},
				}
			: null;

	const raw = cookies.get('theme');
	const themeMode: Theme = raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';

	// The width cookie is the one authority (`#lib/state/sidebar-width.ts`).
	const sidebarWidth = parseSidebarWidth(cookies.get(SIDEBAR_WIDTH.cookie)) ?? SIDEBAR_WIDTH.default;

	// Resolve title/body via tc() at the load edge; the cache stays locale-agnostic.
	const rawAnnouncements = locals.user ? await getActiveAnnouncements(locals.user.id) : [];
	const announcements = rawAnnouncements.map((a) => ({
		id: a.id,
		title: tc(a.title, a.titleI18n, locals.locale),
		body: tc(a.body, a.bodyI18n, locals.locale),
		severity: a.severity,
		startsAt: a.startsAt,
		endsAt: a.endsAt,
		createdAt: a.createdAt,
	}));

	// One confirm token per document load, bound to this connection's visitor hash, and only at the
	// `analytics` tier: below it the ping is not sent, so the hash is not computed. Null while
	// prerendering, where no client address exists and no hook will run for the page.
	const analyticsConfirmToken =
		building || !hasConsent(locals.consentTier, 'analytics')
			? null
			: issueConfirmToken(
					await deriveVisitorId(locals.clientIp ?? getClientAddress(), request.headers.get('user-agent') ?? ''),
				);

	return {
		session,
		themeMode,
		sidebarWidth,
		style: locals.style,
		isAdmin: isAdmin(locals.user),
		announcements,
		debugOwnerActive: locals.debugOwnerId != null,
		analyticsConfirmToken,
		/** True in a page the build wrote as a file: the browser applies what the request would have said. */
		staticDelivery: building,
		/** Resolved request locale; consumed by formatters via page.data.locale to avoid SSR/CSR drift. */
		locale: locals.locale,
	};
};

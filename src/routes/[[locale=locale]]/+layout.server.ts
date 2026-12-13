import { issueConfirmToken } from '#lib/server/analytics/confirm-token.ts';
import { hasConsent } from '#lib/server/analytics/consent.ts';
import { deriveVisitorId } from '#lib/server/analytics/visitor.ts';
import { readAccountShell } from '#lib/server/http/account-shell.ts';
import { parseSidebarWidth, SIDEBAR_WIDTH } from '#lib/state/sidebar-width.ts';
import type { Theme } from '#lib/types/db-enums.ts';
import { building } from '$app/env';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ cookies, locals, depends, request, getClientAddress }) => {
	depends('app:announcements');
	const raw = cookies.get('theme');
	const themeMode: Theme = raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';

	// The width cookie is the one authority (`#lib/state/sidebar-width.ts`).
	const sidebarWidth = parseSidebarWidth(cookies.get(SIDEBAR_WIDTH.cookie)) ?? SIDEBAR_WIDTH.default;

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
		...(await readAccountShell(locals, locals.locale)),
		themeMode,
		sidebarWidth,
		style: locals.style,
		debugOwnerActive: locals.debugOwnerId != null,
		analyticsConfirmToken,
		/** True in a page the build wrote as a file: the browser applies what the request would have said. */
		staticDelivery: building,
		/** Resolved request locale; consumed by formatters via page.data.locale to avoid SSR/CSR drift. */
		locale: locals.locale,
	};
};

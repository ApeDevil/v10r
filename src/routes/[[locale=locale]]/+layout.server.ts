import { issueConfirmToken } from '#lib/server/analytics/confirm-token.ts';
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

	// One confirm token per document load, HMAC-bound to this connection's
	// visitor hash (see analytics/confirm-token.ts). Layout server loads do not
	// rerun on SPA navigation, which is exactly the contract: one token, one
	// ping. The hash is otherwise kept off the TTFB path in the pageview hook —
	// one HMAC here beside the announcements query is noise, not a regression.
	// Null while prerendering: there is no client address at build time
	// (getClientAddress throws and fails the build), and prerendered pages are
	// served statically — no collection hook runs for them, so there is no
	// session a baked token could confirm. initConfirmPing(null) is a no-op.
	const analyticsConfirmToken = building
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

/**
 * YOUR DATA — the authenticated transparency mirror (GDPR Art 15 surface).
 *
 * Deliberately absent: the anonymous pre-signup analytics trail. Linking the
 * hashed visitorId to an identified user is re-identification without a
 * documented Art 6(4) basis — see #lib/server/privacy/report.ts.
 */
import { cookieName as PARAGLIDE_LOCALE_COOKIE } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { CONSENT_COOKIE } from '#lib/server/analytics/config.ts';
import { parseConsentTier } from '#lib/server/analytics/consent.ts';
import { requireAuth } from '#lib/server/http/guards.ts';
import { collectUserData } from '#lib/server/privacy/index.ts';
import type { PageServerLoad } from './$types';

/** Cookie values safe to echo back. Everything else: presence only (session tokens!). */
const SAFE_VALUE_COOKIES = new Set<string>([CONSENT_COOKIE, PARAGLIDE_LOCALE_COOKIE]);

export const load: PageServerLoad = async ({ locals, url, cookies, request, getClientAddress, setHeaders }) => {
	const { user, session } = requireAuth(locals, url.pathname);

	// Personal data — never cacheable by a CDN/proxy for another user
	setHeaders({ 'Cache-Control': 'no-store, private' });

	return {
		title: m.account_data_title(),
		welcome: url.searchParams.get('welcome') === '1',
		words: {
			noAddress: m.account_no_address(),
			providers: m.account_data_heading_oauth(),
			noProviders: m.account_data_oauth_none(),
			provider: m.account_data_oauth_why(),
			discord: m.account_data_oauth_discord_why(),
			telegram: m.account_data_oauth_telegram_why(),
		},
		consentTier: parseConsentTier(cookies.get(CONSENT_COOKIE)),
		deviceCookies: cookies.getAll().map((c) => ({
			name: c.name,
			value: SAFE_VALUE_COOKIES.has(c.name) ? c.value : null,
		})),
		live: {
			ip: getClientAddress(),
			userAgent: request.headers.get('user-agent'),
			acceptLanguage: request.headers.get('accept-language'),
		},
		// Unawaited — streamed; the page renders sections via {#await}
		report: collectUserData(user.id, { currentSessionId: session.id }),
	};
};

/**
 * Consent form actions — progressive enhancement fallback + audit trail.
 * The consent state sets the cookie client-side for instant reactivity, then calls this action
 * via fetch for the audit row; that request states the previous tier, which its cookie no longer holds.
 *
 * Rate-limited: this is an unauthenticated write into the consent audit table
 * (the GDPR Art. 7(1) evidence trail, retained ~13 months) — without a limiter
 * it is a free DB-write amplifier. 10/hour per IP is far above any legitimate
 * banner interaction rate.
 */

import { fail } from '@sveltejs/kit';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { CONSENT_COOKIE, CONSENT_MAX_AGE, SESSION_COOKIE } from '#lib/server/analytics/config.ts';
import { hasConsent, parseConsentTier } from '#lib/server/analytics/consent.ts';
import { recordConsentEvent } from '#lib/server/db/analytics/consent-mutations.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { deferAfterResponse } from '#lib/server/platform/index.ts';
import type { Actions } from './$types';

const limiter = createLimiter('rl:consent:set', 10, '1 h');

export const actions: Actions = {
	set: async (event) => {
		const { request, cookies } = event;
		const ip = getClientIp(event);
		const { success } = await limiter.limit(ipLimitKey(ip));
		if (!success) return fail(429, { error: 'Rate limited' });

		const formData = await request.formData();
		const raw = formData.get('tier');
		if (typeof raw !== 'string') return fail(400, { error: 'Missing tier' });

		const tier = parseConsentTier(raw);

		const stated = formData.get('previous');
		const previousRaw = typeof stated === 'string' ? stated : cookies.get(CONSENT_COOKIE);
		const previousTier = previousRaw ? parseConsentTier(previousRaw) : null;
		const action = previousTier === null ? 'grant' : 'change';

		cookies.set(CONSENT_COOKIE, tier, {
			path: '/',
			httpOnly: false,
			secure: true,
			sameSite: 'lax',
			maxAge: CONSENT_MAX_AGE,
		});

		if (!hasConsent(tier, 'analytics')) cookies.delete(SESSION_COOKIE, { path: '/' });

		// The cookie is the critical work — it is what the visitor's choice actually
		// changes. The audit-trail row is its tail, and it carries no visitor key.
		deferAfterResponse('consent:record', () =>
			recordConsentEvent({ action, tierBefore: previousTier, tierAfter: tier }),
		);
	},
};

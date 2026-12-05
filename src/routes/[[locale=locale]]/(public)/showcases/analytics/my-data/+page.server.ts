/**
 * My Data — shows what the analytics system could collect about the current visitor.
 * Each data point is grouped by the consent tier that would enable it.
 */

import { CONSENT_COOKIE, SESSION_COOKIE } from '#lib/server/analytics/config.ts';
import { parseConsentTier } from '#lib/server/analytics/consent.ts';
import { classifyUserAgent, geoFromHeaders } from '#lib/server/analytics/enrich.ts';
import { deriveVisitorId } from '#lib/server/analytics/visitor.ts';
import { maskIp } from '#lib/server/privacy/index.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ request, cookies, getClientAddress, locals, setHeaders }) => {
	// Prevent caching of personal data
	setHeaders({ 'Cache-Control': 'no-store, private' });

	// Same address resolution as every collector (hook, beacons): if these ever
	// diverge, the hash shown to the visitor is not the hash stored about them.
	const ip = locals.clientIp ?? getClientAddress();
	const ua = request.headers.get('user-agent') ?? '';
	const acceptLanguage = request.headers.get('accept-language') ?? '';
	const referrer = request.headers.get('referer') ?? '';
	const visitorId = await deriveVisitorId(ip, ua);
	const consentTier = parseConsentTier(cookies.get(CONSENT_COOKIE));
	const { device, browser } = classifyUserAgent(ua);

	return {
		consentTier,
		necessary: {
			visitorId,
			path: '/showcases/analytics/my-data',
			sessionCookie: cookies.get(SESSION_COOKIE) ? 'present' : 'not set',
			country: geoFromHeaders(request.headers) ?? 'not resolved',
		},
		analytics: {
			referrer: referrer || null,
			acceptLanguage,
			maskedIp: maskIp(ip),
			userAgent: ua,
			device,
			browser,
		},
		rawIpNote: 'Raw IP is never stored — only the hash above',
		hashing: {
			maskedIp: maskIp(ip),
			uaTruncated: ua.length > 50 ? `${ua.slice(0, 50)}...` : ua,
			resultHash: visitorId,
		},
	};
};

export const prerender = false;

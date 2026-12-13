import { fail } from '@sveltejs/kit';
import * as m from '#lib/paraglide/messages.js';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { CONSENT_COOKIE, SESSION_COOKIE } from '#lib/server/analytics/config.ts';
import { hasConsent, parseConsentTier } from '#lib/server/analytics/consent.ts';
import { classifyUserAgent, geoFromHeaders } from '#lib/server/analytics/enrich.ts';
import { deriveVisitorId } from '#lib/server/analytics/visitor.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import {
	type AnalyticsSessionRecord,
	eraseAnalyticsSession,
	isAnalyticsSessionId,
	maskIp,
	readAnalyticsSession,
} from '#lib/server/privacy/index.ts';
import type { Actions, PageServerLoad } from './$types';

const rightsLimiter = createLimiter('rl:privacy:analytics-session', 10, '10 m');

function serializeRecord(record: AnalyticsSessionRecord) {
	return {
		session: {
			...record.session,
			startedAt: record.session.startedAt.toISOString(),
			endedAt: record.session.endedAt?.toISOString() ?? null,
			confirmedAt: record.session.confirmedAt?.toISOString() ?? null,
		},
		events: record.events.map((e) => ({ ...e, timestamp: e.timestamp.toISOString() })),
		eventsTruncated: record.eventsTruncated,
	};
}

export const load: PageServerLoad = async ({ request, cookies, getClientAddress, locals, setHeaders }) => {
	setHeaders({ 'Cache-Control': 'no-store, private' });

	// Same address resolution as every collector (hook, beacons): if these ever
	// diverge, the hash shown to the visitor is not the hash stored about them.
	const ip = locals.clientIp ?? getClientAddress();
	const ua = request.headers.get('user-agent') ?? '';
	const acceptLanguage = request.headers.get('accept-language') ?? '';
	const referrer = request.headers.get('referer') ?? '';
	const consentTier = parseConsentTier(cookies.get(CONSENT_COOKIE));
	const visitorId = hasConsent(consentTier, 'analytics') ? await deriveVisitorId(ip, ua).catch(() => null) : null;
	const { device, browser } = classifyUserAgent(ua);
	const locale = locals.locale;

	return {
		consentTier,
		necessary: {
			visitorId: visitorId ?? m.showcase_analytics_mydata_value_none({}, { locale }),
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
		rightsScope: m.showcase_analytics_mydata_rights_scope({}, { locale }),
		hashing: {
			maskedIp: maskIp(ip),
			uaTruncated: ua.length > 50 ? `${ua.slice(0, 50)}...` : ua,
			resultHash: visitorId ?? m.showcase_analytics_mydata_value_none({}, { locale }),
		},
	};
};

export const actions: Actions = {
	export: async (event) => {
		const { cookies, locals } = event;
		const { success } = await rightsLimiter.limit(ipLimitKey(locals.clientIp ?? event.getClientAddress()));
		if (!success)
			return fail(429, { notice: m.showcase_analytics_mydata_rights_limited({}, { locale: locals.locale }) });
		const sessionId = cookies.get(SESSION_COOKIE);
		const record = isAnalyticsSessionId(sessionId) ? await readAnalyticsSession(sessionId) : null;
		if (!record) return { notice: m.showcase_analytics_mydata_rights_none({}, { locale: locals.locale }) };
		return { record: JSON.stringify(serializeRecord(record), null, 2) };
	},
	erase: async (event) => {
		const { cookies, locals } = event;
		const { success } = await rightsLimiter.limit(ipLimitKey(locals.clientIp ?? event.getClientAddress()));
		if (!success)
			return fail(429, { notice: m.showcase_analytics_mydata_rights_limited({}, { locale: locals.locale }) });
		const sessionId = cookies.get(SESSION_COOKIE);
		if (!isAnalyticsSessionId(sessionId)) {
			return { notice: m.showcase_analytics_mydata_rights_none({}, { locale: locals.locale }) };
		}
		const erased = await eraseAnalyticsSession(sessionId);
		cookies.delete(SESSION_COOKIE, { path: '/' });
		return {
			notice: m.showcase_analytics_mydata_rights_erased(
				{ events: erased.events, sessions: erased.sessions },
				{ locale: locals.locale },
			),
		};
	},
};

export const prerender = false;

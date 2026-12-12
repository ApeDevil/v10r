/**
 * One anonymous pageview: the event row and its session row.
 *
 * Three callers write it. The pageview hook writes it for a page the server rendered to a visitor
 * at the `analytics` tier, from the request itself. Below that tier a render is only counted
 * (`page-request-buffer.ts`), and the confirm ping writes the pageview once the page's script
 * runs (`api/analytics/journey/confirm`). The landing endpoint writes it for a page the CDN served
 * as a file, where no hook ran (`api/analytics/journey/landing`).
 */
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { recordEvent, upsertSession } from '#lib/server/db/analytics/mutations.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { type ConsentTier, deriveCookielessSessionId } from './consent';
import { deriveVisitorId } from './visitor';

/**
 * Per-IP ceiling on anonymous pageview writes.
 *
 * Sized well above real browsing (a fast reader on a shared NAT is nowhere near
 * 120 pageviews a minute) and far below what a script can produce. Bucketed by
 * /64 at the call site — an IPv6 client rotating inside its own allocation would
 * otherwise get a fresh bucket per request and this would be decorative.
 *
 * When Upstash is unavailable it counts in this process (the default policy): the pageview
 * write costs two database statements, and the day Upstash ran out of quota was the day a
 * crawl sent the most requests. A local count is weaker, and it is still a ceiling.
 */
const pageviewLimiter = createLimiter('rl:analytics:pageview', 120, '1 m');

export interface AnonymousPageview {
	ip: string;
	ua: string;
	path: string;
	/** The templated route: the cardinality-bounded grouping key. */
	route: string;
	consentTier: ConsentTier;
	referrer: string | undefined;
	/** Connection-derived, so collectable at every tier (see enrich.ts). */
	country: string | undefined;
	/** UA-derived — terminal configuration, so `analytics` tier only. */
	device: string | undefined;
	browser: string | undefined;
	/** The consented cookie session; null derives the cookieless daily id from the visitor hash. */
	sessionId: string | null;
	debugOwnerId: string | null;
	/** A script sent the request that carries this pageview, so its session is confirmed in the same write. */
	confirmed?: boolean;
}

/** Writes the pageview unless this address is over its ceiling; returns the session it belongs to. */
export async function recordAnonymousPageview(pageview: AnonymousPageview): Promise<{ sessionId: string } | null> {
	const { ip, ua, path, route, consentTier, referrer, country, device, browser, debugOwnerId } = pageview;
	const { success } = await pageviewLimiter.limit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!success) return null;

	const visitorId = await deriveVisitorId(ip, ua);
	const sessionId = pageview.sessionId ?? (await deriveCookielessSessionId(visitorId));
	await Promise.all([
		recordEvent({
			sessionId,
			visitorId,
			eventType: 'pageview',
			path,
			route,
			referrer,
			consentTier,
			debugOwnerId,
		}),
		upsertSession({
			id: sessionId,
			visitorId,
			entryPath: path,
			exitPath: path,
			country,
			device,
			browser,
			consentTier,
			pairedAdminUserId: debugOwnerId,
			debugOwnerId,
			clientIp: ip,
			humanConfirmedAt: pageview.confirmed ? new Date() : undefined,
		}),
	]);
	return { sessionId };
}

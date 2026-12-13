/**
 * Confirmation ping ingest: marks the caller's consented session as one whose page ran our script
 * (`sessions.human_confirmed_at`). Sessions without it stay unconfirmed, which is where
 * browser-shaped crawler traffic lands.
 *
 * Answers only at the `analytics` tier, as the client sends only there (`confirm-ping.ts`). The
 * pageview itself was written by the hook that rendered the page, so this only confirms.
 *
 * Nested under `/api/analytics/journey` so it inherits that prefix's CSRF exemption (sendBeacon
 * cannot set headers) and its Origin-check contract. Every refusal is a silent 204: a 4xx would
 * make this endpoint an oracle for probing which tokens verify.
 */
import * as v from 'valibot';
import { isBot } from '#lib/analytics/collect-policy.ts';
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { SESSION_COOKIE } from '#lib/server/analytics/config.ts';
import { verifyConfirmToken } from '#lib/server/analytics/confirm-token.ts';
import { hasConsent } from '#lib/server/analytics/consent.ts';
import { deriveVisitorId } from '#lib/server/analytics/visitor.ts';
import { confirmSession } from '#lib/server/db/analytics/mutations.ts';
import { MAX_BEACON_BODY_BYTES, payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiNoContent } from '#lib/server/http/response.ts';
import { dev } from '$app/env';
import { ANALYTICS_DEV_TRACKING } from '$app/env/private';
import type { RequestHandler } from './$types';

const ConfirmBody = v.object({
	token: v.pipe(v.string(), v.maxLength(128)),
});

/** One ping per document load — 30/min absorbs a tab-restoring session comfortably. */
const limiter = createLimiter('rl:analytics:confirm', 30, '1 m');

export const POST: RequestHandler = async ({ request, cookies, getClientAddress, locals, url }) => {
	if (dev && ANALYTICS_DEV_TRACKING !== 'true') return apiNoContent();

	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) {
		return apiError(403, 'forbidden', 'Cross-origin beacon rejected');
	}
	if (!hasConsent(locals.consentTier, 'analytics')) return apiNoContent();

	const ua = request.headers.get('user-agent') ?? '';
	if (isBot(ua)) return apiNoContent();

	const ip = locals.clientIp ?? getClientAddress();
	const { success, reset } = await limiter.limit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!success) return rateLimitResponse(reset);

	const read = await readJsonBounded(request, MAX_BEACON_BODY_BYTES);
	if (!read.ok) {
		if (read.reason === 'too_large') return payloadTooLargeResponse(MAX_BEACON_BODY_BYTES);
		return apiNoContent();
	}

	const parsed = v.safeParse(ConfirmBody, read.value);
	if (!parsed.success) return apiNoContent();

	const visitorId = await deriveVisitorId(ip, ua);
	if (!verifyConfirmToken(parsed.output.token, visitorId)) return apiNoContent();

	const sessionId = cookies.get(SESSION_COOKIE);
	if (sessionId) await confirmSession(sessionId).catch(() => {});
	return apiNoContent();
};

import { and, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { sweepVisitorDaySalts } from '#lib/server/db/analytics/visitor-day-salts.ts';
import { db } from '#lib/server/db/index.ts';
import {
	botHits,
	consentEvents,
	dailyPageStats,
	events,
	pageRequestCounts,
	pairingCodes,
	sessions,
	userEvents,
} from '#lib/server/db/schema/analytics/index.ts';
import { PAIRED_SESSION_TTL_MS } from '#lib/server/pairing/index.ts';
import { retentionCutoff } from '#lib/server/retention/index.ts';

const EXPIRED_PAIRING_CODE_GRACE_MS = 60 * 60 * 1000;
const CONSUMED_PAIRING_CODE_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Delete expired analytics rows. Every window comes from `retention/schedule.ts`;
 * the pairing-code grace periods below do not, because a pairing code carries its
 * own `expires_at` — it is garbage collection, not a retention promise.
 *
 * Everything lives in ONE job on purpose. Vercel Hobby rejects any cron that
 * fires more than once a day and fails the WHOLE deployment when it sees one,
 * so extra retention jobs would each cost a scarce daily slot. Retention is also
 * naturally batch work — there is nothing to gain from separate schedules.
 *
 * Returns the number of deleted anonymous events.
 */
export async function analyticsCleanup(): Promise<number> {
	const eventCutoff = retentionCutoff('analytics-events');
	const sessionCutoff = retentionCutoff('analytics-sessions');
	const userEventCutoff = retentionCutoff('analytics-user-events');
	const consentCutoff = retentionCutoff('consent-events');
	const botHitCutoff = retentionCutoff('bot-hits');

	const expiredPairingCodeCutoff = new Date(Date.now() - EXPIRED_PAIRING_CODE_GRACE_MS);
	const consumedPairingCodeCutoff = new Date(Date.now() - CONSUMED_PAIRING_CODE_KEEP_MS);
	const pairedSessionCutoff = new Date(Date.now() - PAIRED_SESSION_TTL_MS);

	const [{ count: eventCount }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(events)
		.where(lt(events.timestamp, eventCutoff));

	await db.delete(events).where(lt(events.timestamp, eventCutoff));
	await db.delete(sessions).where(lt(sessions.startedAt, sessionCutoff));
	await sweepVisitorDaySalts(retentionCutoff('visitor-day-salts').toISOString().slice(0, 10));
	// Authenticated lane. Ages out on its own longer window; account deletion
	// erases it immediately via FK cascade, independently of this sweep.
	await db.delete(userEvents).where(lt(userEvents.timestamp, userEventCutoff));
	await db.delete(consentEvents).where(lt(consentEvents.timestamp, consentCutoff));

	// Bot lane. A longer window than the human lane because there is no data-
	// minimisation duty pulling the other way — the table holds no identifier of
	// any kind — and crawl cadence is only legible over months. Bounded all the
	// same: an append-only table with no sweep grows without limit, and this one is
	// fed by whatever chooses to point itself at the site.
	await db.delete(botHits).where(lt(botHits.timestamp, botHitCutoff));

	// Rollup aggregates, on the window the public privacy page promises.
	// The column is a `date` in string mode, so the cutoff is compared as a
	// calendar date, not a timestamp.
	const aggregateCutoff = retentionCutoff('analytics-aggregates');
	await db.delete(dailyPageStats).where(lt(dailyPageStats.date, aggregateCutoff.toISOString().slice(0, 10)));
	const pageRequestCutoff = retentionCutoff('page-request-counts');
	await db.delete(pageRequestCounts).where(lt(pageRequestCounts.day, pageRequestCutoff.toISOString().slice(0, 10)));

	await db
		.delete(pairingCodes)
		.where(and(isNull(pairingCodes.consumedAt), lt(pairingCodes.expiresAt, expiredPairingCodeCutoff)));
	await db.delete(pairingCodes).where(lt(pairingCodes.consumedAt, consumedPairingCodeCutoff));

	await db
		.update(sessions)
		.set({ pairedAdminUserId: null, pairedAt: null })
		.where(and(isNotNull(sessions.pairedAt), lt(sessions.pairedAt, pairedSessionCutoff)));

	return Number(eventCount);
}

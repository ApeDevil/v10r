/**
 * Access (Art 15) and erasure (Art 17) for a visitor without an account, scoped to the one
 * analytics session the requester proves they hold: the random `_v10r_sid` cookie their browser
 * sends with the request. Nothing is looked up by address or browser, so two people behind one
 * address with the same browser build never see or delete each other's rows, and no new
 * identifier is collected to answer the request.
 *
 * Rows of earlier sessions carry only a visitor id keyed by their day's salt; once the salt is
 * swept they match no connection, and before that a match by address would be ambiguous. Both
 * are Art 11 cases, stated on the page and in the policy rather than answered with a guess.
 */
import { asc, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { events, sessions } from '#lib/server/db/schema/analytics/index.ts';

const SESSION_ID = /^s_[0-9a-f]{16}$/;
const MAX_EVENTS = 500;

export function isAnalyticsSessionId(value: string | undefined): value is string {
	return value !== undefined && SESSION_ID.test(value);
}

export interface AnalyticsSessionRecord {
	session: {
		id: string;
		visitorId: string;
		startedAt: Date;
		endedAt: Date | null;
		pageCount: number;
		entryPath: string;
		exitPath: string | null;
		device: string | null;
		browser: string | null;
		country: string | null;
		consentTier: string;
		ipClass: string | null;
		confirmedAt: Date | null;
	};
	events: {
		eventType: string;
		path: string;
		referrer: string | null;
		metadata: Record<string, string | number | boolean> | null;
		timestamp: Date;
	}[];
	eventsTruncated: boolean;
}

export async function readAnalyticsSession(sessionId: string): Promise<AnalyticsSessionRecord | null> {
	if (!isAnalyticsSessionId(sessionId)) return null;
	const [session] = await db
		.select({
			id: sessions.id,
			visitorId: sessions.visitorId,
			startedAt: sessions.startedAt,
			endedAt: sessions.endedAt,
			pageCount: sessions.pageCount,
			entryPath: sessions.entryPath,
			exitPath: sessions.exitPath,
			device: sessions.device,
			browser: sessions.browser,
			country: sessions.country,
			consentTier: sessions.consentTier,
			ipClass: sessions.ipClass,
			confirmedAt: sessions.humanConfirmedAt,
		})
		.from(sessions)
		.where(eq(sessions.id, sessionId));
	if (!session) return null;
	const rows = await db
		.select({
			eventType: events.eventType,
			path: events.path,
			referrer: events.referrer,
			metadata: events.metadata,
			timestamp: events.timestamp,
		})
		.from(events)
		.where(eq(events.sessionId, sessionId))
		.orderBy(asc(events.timestamp))
		.limit(MAX_EVENTS + 1);
	return { session, events: rows.slice(0, MAX_EVENTS), eventsTruncated: rows.length > MAX_EVENTS };
}

export async function eraseAnalyticsSession(sessionId: string): Promise<{ events: number; sessions: number }> {
	if (!isAnalyticsSessionId(sessionId)) return { events: 0, sessions: 0 };
	return db.transaction(async (tx) => {
		const erasedEvents = await tx.delete(events).where(eq(events.sessionId, sessionId)).returning({ id: events.id });
		const erasedSessions = await tx.delete(sessions).where(eq(sessions.id, sessionId)).returning({ id: sessions.id });
		return { events: erasedEvents.length, sessions: erasedSessions.length };
	});
}

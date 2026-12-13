/**
 * The visitor key: how a consented connection is pseudonymised, one UTC day at a time.
 *
 * `hashVisitorId` in `consent.ts` stays a pure function of its key; this module decides the
 * key. Each UTC day has its own random salt in `analytics.visitor_day_salts`, and the day's
 * key is `HMAC(subkey, salt)`: a database read alone cannot recompute it (the subkey is not in
 * the database), and once the retention sweep deletes the salt, the subkey alone cannot either.
 * So a visitor id links rows of one day and never across days, and a past day's rows can no
 * longer be matched to anyone's address and browser (`docs/blueprint/analytics/
 * privacy-semantics-assessment.md` § 11).
 *
 * Only the `analytics` tier asks for a visitor id: the pageview rows, the beacons and the
 * debug pairing. Below it nothing per visitor is computed.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { claimVisitorDaySalt } from '#lib/server/db/analytics/visitor-day-salts.ts';
import { deriveSubkey, SUBKEY_PURPOSES } from '#lib/server/security/index.ts';
import { hashVisitorId } from './consent';

let cachedDay: { day: string; key: Promise<string> } | null = null;

function utcDay(now: Date): string {
	return now.toISOString().slice(0, 10);
}

async function dayKey(day: string): Promise<string> {
	const salt = await claimVisitorDaySalt(day, randomBytes(32).toString('hex'));
	return createHmac('sha256', deriveSubkey(SUBKEY_PURPOSES.analyticsVisitor)).update(salt).digest('hex');
}

function keyOf(day: string): Promise<string> {
	if (cachedDay?.day !== day) {
		const key = dayKey(day);
		cachedDay = { day, key };
		key.catch(() => {
			if (cachedDay?.key === key) cachedDay = null;
		});
	}
	return cachedDay.key;
}

/** The pseudonymous visitor id written to `analytics.events` / `analytics.sessions` today. */
export async function deriveVisitorId(ip: string, userAgent: string, now: Date = new Date()): Promise<string> {
	return hashVisitorId(`${ip}:${userAgent}`, await keyOf(utcDay(now)));
}

/** Forget the cached day key, so the next derivation reads the salt table again. */
export function forgetVisitorDayKey(): void {
	cachedDay = null;
}

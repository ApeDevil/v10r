/**
 * Notification digest — one email for everything that happened in the window.
 *
 * WHY THIS IS NOT THE OUTBOX WORKER: the outbox drains rows that already exist.
 * A digest has none to drain — `routeExternal` schedules no email for digest users,
 * so this job is what turns a window of notifications into an email in the first
 * place. It writes into the same outbox afterwards, so retry, backoff and
 * dead-lettering all still apply unchanged. Telegram, Discord and push never wait
 * for it: they left with the event.
 *
 * SCHEDULING REALITY: Vercel Hobby rejects sub-daily crons, so `weekly` cannot
 * have its own schedule — it is a code-level gate inside the same daily run
 * (a 7-day window instead of 1). And with ±59min jitter on both this job and the
 * delivery drain, a digest lands 0–24h after generation. Tighter guarantees are
 * not achievable on daily crons.
 */

import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import {
	claimDigestRecipients,
	createDigestCarrier,
	getOrCreateSettings,
} from '#lib/server/db/notifications/mutations.ts';
import { getNotificationsSince } from '#lib/server/db/notifications/queries.ts';
import { userPreferences } from '#lib/server/db/schema/personalization/user-preferences.ts';
import { getEmailAddress } from '#lib/server/db/user/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { createDigestDelivery } from './outbox';
import { renderDigest } from './render-message';
import { typesInDigest } from './router';

/** Cap on notifications pulled per user per digest — the renderer trims further. */
const MAX_ITEMS_PER_DIGEST = 200;

const WINDOW_MS = { daily: 24 * 60 * 60 * 1000, weekly: 7 * 24 * 60 * 60 * 1000 } as const;

export interface DigestRunResult {
	claimed: number;
	sent: number;
	empty: number;
	failed: number;
}

/**
 * Build and enqueue digests for one frequency.
 *
 * Users are CLAIMED atomically first — `last_digest_at` is stamped in the same
 * statement that selects them — so a second cron fire inside the same window
 * matches zero rows and sends nothing.
 */
export async function runDigest(frequency: 'daily' | 'weekly', now: Date = new Date()): Promise<DigestRunResult> {
	const cutoff = new Date(now.getTime() - WINDOW_MS[frequency]);
	const claimed = await claimDigestRecipients(frequency, cutoff);

	let sent = 0;
	let empty = 0;
	let failed = 0;

	for (const { userId, previousDigestAt } of claimed) {
		try {
			const settings = await getOrCreateSettings(userId);
			const types = settings ? typesInDigest(settings) : [];
			if (types.length === 0 || !(await getEmailAddress(userId))) {
				empty++;
				continue;
			}

			// Email switched on again after months reports the last two windows, not the months between.
			const oldest = new Date(now.getTime() - 2 * WINDOW_MS[frequency]);
			const since = previousDigestAt ? new Date(Math.max(previousDigestAt.getTime(), oldest.getTime())) : cutoff;
			const items = await getNotificationsSince(userId, since, MAX_ITEMS_PER_DIGEST, types);
			if (items.length === 0) {
				empty++;
				continue;
			}

			const [prefs] = await db
				.select({ locale: userPreferences.locale })
				.from(userPreferences)
				.where(eq(userPreferences.userId, userId))
				.limit(1);
			const locale = prefs?.locale ?? 'en';

			const carrier = await createDigestCarrier(userId, items.length);
			if (!carrier) {
				failed++;
				continue;
			}

			await createDigestDelivery(carrier.id, 'email', renderDigest(items, locale).body);
			sent++;
		} catch (err) {
			// One user's failure must not abort the run. They were already claimed,
			// so they wait for the next window rather than blocking everyone else.
			failed++;
			console.error(`[notification-digest] user ${userId} failed:`, describeFailure(err));
		}
	}

	return { claimed: claimed.length, sent, empty, failed };
}

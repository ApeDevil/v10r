import { eq, lt } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { visitorDaySalts } from '#lib/server/db/schema/analytics/index.ts';

/**
 * The salt of one UTC day: the candidate if this call created the day's row, else the stored one.
 * The call that creates a day's row also deletes every earlier day's, so a salt outlives its day
 * only until the first consented request of the next; the daily sweep covers days without one.
 */
export async function claimVisitorDaySalt(day: string, candidate: string): Promise<string> {
	const [created] = await db
		.insert(visitorDaySalts)
		.values({ day, salt: candidate })
		.onConflictDoNothing()
		.returning({ salt: visitorDaySalts.salt });
	if (created) {
		await db.delete(visitorDaySalts).where(lt(visitorDaySalts.day, day));
		return created.salt;
	}
	const [stored] = await db
		.select({ salt: visitorDaySalts.salt })
		.from(visitorDaySalts)
		.where(eq(visitorDaySalts.day, day));
	if (!stored) throw new Error(`visitor day salt for ${day} vanished between insert and read`);
	return stored.salt;
}

/** Delete every salt of a day before `day`: the retention sweep. */
export async function sweepVisitorDaySalts(day: string): Promise<void> {
	await db.delete(visitorDaySalts).where(lt(visitorDaySalts.day, day));
}

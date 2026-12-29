import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { tribe, tribeFollow, tribeMember } from '#lib/server/db/schema/tribe/index.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { tribesOfSeed } from './follow-tribe.ts';

export async function recordTribeVisit(seed: TribeSeed, userId: string): Promise<void> {
	await Promise.all([
		db
			.update(tribeMember)
			.set({ lastVisitedAt: sql`now()` })
			.from(tribe)
			.where(
				and(
					eq(tribe.seedType, seed.type),
					eq(tribe.seedId, seed.id),
					eq(tribeMember.tribeId, tribe.id),
					eq(tribeMember.userId, userId),
					sql`${tribeMember.lastVisitedAt} < ${tribe.lastActivityAt}`,
				),
			),
		db
			.update(tribeFollow)
			.set({ noticeSentAt: null })
			.where(
				and(
					eq(tribeFollow.userId, userId),
					isNotNull(tribeFollow.noticeSentAt),
					inArray(tribeFollow.tribeId, tribesOfSeed(seed)),
				),
			),
	]);
}

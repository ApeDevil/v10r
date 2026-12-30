import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { createId } from '#lib/server/db/id.ts';
import { type DbHandle, db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeAgeVote, tribeDecision } from '#lib/server/db/schema/tribe/index.ts';
import type { AgeLevel, VotableAgeLevel } from '#lib/tribe/age.ts';
import { type AgeVoteTally, NEW_ACCOUNT_DAYS, votedAgeLevel } from '#lib/tribe/raise-rule.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { joinTribe, openTribe } from '../open-tribe.ts';
import { seedIs } from './community-age-level.ts';

const wallClock = sql`clock_timestamp()`;

async function votesSinceLastUndo(tx: DbHandle, tribeId: string, above: AgeLevel): Promise<AgeVoteTally[]> {
	const [lastUndo] = await tx
		.select({ at: tribeDecision.decidedAt })
		.from(tribeDecision)
		.where(and(eq(tribeDecision.tribeId, tribeId), eq(tribeDecision.type, 'age_undo')))
		.orderBy(desc(tribeDecision.decidedAt))
		.limit(1);
	const isEstablished = sql`${user.createdAt} <= now() - make_interval(days => ${NEW_ACCOUNT_DAYS})`;
	return tx
		.select({
			ageLevel: tribeAgeVote.ageLevel,
			establishedVotes: sql`count(*) FILTER (WHERE ${isEstablished})`.mapWith(Number),
			newAccountVotes: sql`count(*) FILTER (WHERE NOT ${isEstablished})`.mapWith(Number),
		})
		.from(tribeAgeVote)
		.innerJoin(user, eq(user.id, tribeAgeVote.userId))
		.where(
			and(
				eq(tribeAgeVote.tribeId, tribeId),
				gt(tribeAgeVote.ageLevel, above as VotableAgeLevel),
				sql`${user.banned} IS NOT TRUE`,
				lastUndo && gt(tribeAgeVote.castAt, lastUndo.at),
			),
		)
		.groupBy(tribeAgeVote.ageLevel);
}

export async function castAgeVote(vote: {
	seed: TribeSeed;
	ageLevel: VotableAgeLevel;
	voterId: string;
}): Promise<{ communityAgeLevel: AgeLevel }> {
	return db.transaction(async (tx) => {
		const tribeId = await openTribe(tx, vote.seed);
		await joinTribe(tx, tribeId, vote.voterId);
		await tx
			.insert(tribeAgeVote)
			.values({ tribeId, userId: vote.voterId, ageLevel: vote.ageLevel, castAt: wallClock })
			.onConflictDoUpdate({
				target: [tribeAgeVote.tribeId, tribeAgeVote.userId],
				set: { ageLevel: vote.ageLevel, castAt: wallClock },
			});

		const [{ communityAgeLevel }] = await tx
			.select({ communityAgeLevel: tribe.communityAgeLevel })
			.from(tribe)
			.where(eq(tribe.id, tribeId));
		const voted = votedAgeLevel(await votesSinceLastUndo(tx, tribeId, communityAgeLevel));
		if (voted <= communityAgeLevel) return { communityAgeLevel };

		await tx.update(tribe).set({ communityAgeLevel: voted }).where(eq(tribe.id, tribeId));
		await tx.insert(tribeDecision).values({
			id: createId.tribeDecision(),
			tribeId,
			type: 'age_raise',
			decidedByAttribution: 'system',
			decidedAt: wallClock,
			ageLevel: voted,
		});
		return { communityAgeLevel: voted };
	});
}

export async function withdrawAgeVote(vote: { seed: TribeSeed; voterId: string }): Promise<void> {
	const seedTribe = db.select({ id: tribe.id }).from(tribe).where(seedIs(vote.seed));
	await db
		.delete(tribeAgeVote)
		.where(and(eq(tribeAgeVote.userId, vote.voterId), inArray(tribeAgeVote.tribeId, seedTribe)));
}

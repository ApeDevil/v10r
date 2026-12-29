import { and, eq, inArray } from 'drizzle-orm';
import type { FollowTribeInput } from '#lib/schemas/tribe/follow.ts';
import { db } from '#lib/server/db/index.ts';
import { tribe, tribeFollow } from '#lib/server/db/schema/tribe/index.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { admitTribeReader } from '../age/index.ts';
import { openTribe } from '../open-tribe.ts';
import { registeredSeedTypes } from '../registered-seed-types.ts';
import type { SeedTypes } from '../seed-types.ts';

export function tribesOfSeed(seed: TribeSeed) {
	return db
		.select({ id: tribe.id })
		.from(tribe)
		.where(and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id)));
}

export async function setTribeFollow(
	{ seed, isFollowing }: FollowTribeInput,
	reader: { userId: string; locale: string },
	seedTypes: SeedTypes = registeredSeedTypes,
): Promise<{ isFollowing: boolean }> {
	const { userId, locale } = reader;
	if (!isFollowing) {
		await db
			.delete(tribeFollow)
			.where(and(eq(tribeFollow.userId, userId), inArray(tribeFollow.tribeId, tribesOfSeed(seed))));
		return { isFollowing };
	}
	const { authorAgeLevel } = await seedTypes.admit(seed, 'follow', locale);
	await admitTribeReader({ seed, authorAgeLevel, viewerId: userId });
	await db.transaction(async (tx) => {
		const tribeId = await openTribe(tx, seed);
		await tx.insert(tribeFollow).values({ tribeId, userId }).onConflictDoNothing();
	});
	return { isFollowing };
}

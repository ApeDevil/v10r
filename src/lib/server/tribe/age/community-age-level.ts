import { and, eq, inArray } from 'drizzle-orm';
import { admitsAgeLevel, highestAdmittedAgeLevel, requireAgeAdmission } from '#lib/server/age-gate/index.ts';
import { db } from '#lib/server/db/index.ts';
import { tribe } from '#lib/server/db/schema/tribe/index.ts';
import { type AgeLevel, effectiveAgeLevel } from '#lib/tribe/age.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

export const seedIs = (seed: TribeSeed) => and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id));

export async function admitTribeReader(reading: {
	seed: TribeSeed;
	authorAgeLevel: AgeLevel;
	viewerId: string | null;
}): Promise<void> {
	const [opened] = await db
		.select({ communityAgeLevel: tribe.communityAgeLevel })
		.from(tribe)
		.where(seedIs(reading.seed));
	await requireAgeAdmission(
		effectiveAgeLevel(reading.authorAgeLevel, opened?.communityAgeLevel ?? 0),
		reading.viewerId,
	);
}

export async function admittedSeedIds(reading: {
	seedType: string;
	authorAgeLevels: ReadonlyMap<string, AgeLevel>;
	viewerId: string | null;
}): Promise<Set<string>> {
	const { seedType, authorAgeLevels, viewerId } = reading;
	if (authorAgeLevels.size === 0) return new Set();
	const [opened, highestAdmitted] = await Promise.all([
		db
			.select({ seedId: tribe.seedId, communityAgeLevel: tribe.communityAgeLevel })
			.from(tribe)
			.where(and(eq(tribe.seedType, seedType), inArray(tribe.seedId, [...authorAgeLevels.keys()]))),
		highestAdmittedAgeLevel(viewerId),
	]);
	const communityAgeLevels = new Map(opened.map(({ seedId, communityAgeLevel }) => [seedId, communityAgeLevel]));
	const admitted = [...authorAgeLevels].filter(([seedId, authorAgeLevel]) =>
		admitsAgeLevel(effectiveAgeLevel(authorAgeLevel, communityAgeLevels.get(seedId) ?? 0), highestAdmitted),
	);
	return new Set(admitted.map(([seedId]) => seedId));
}

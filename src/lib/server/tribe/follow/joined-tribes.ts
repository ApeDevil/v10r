import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import { admitsAgeLevel } from '#lib/server/age-gate/index.ts';
import { db } from '#lib/server/db/index.ts';
import { tribe, tribeFollow, tribeMember } from '#lib/server/db/schema/tribe/index.ts';
import { type AgeLevel, effectiveAgeLevel } from '#lib/tribe/age.ts';
import { type JoinedTribePage, TRIBES_PER_ACCOUNT_PAGE } from '#lib/tribe/follow.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { registeredSeedTypes } from '../registered-seed-types.ts';
import type { SeedDescription, SeedTypes } from '../seed-types.ts';

interface ActivityPosition {
	activityMicros: string;
	tribeId: string;
}

function encodePosition({ activityMicros, tribeId }: ActivityPosition): string {
	return Buffer.from(JSON.stringify([activityMicros, tribeId])).toString('base64url');
}

function readPosition(cursor: string): ActivityPosition | null {
	try {
		const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf-8'));
		if (!Array.isArray(parsed)) return null;
		const [activityMicros, tribeId] = parsed;
		if (typeof activityMicros !== 'string' || !/^\d{1,16}$/.test(activityMicros)) return null;
		if (typeof tribeId !== 'string' || !/^[\w-]{1,64}$/.test(tribeId)) return null;
		return { activityMicros, tribeId };
	} catch {
		return null;
	}
}

function after({ activityMicros, tribeId }: ActivityPosition): SQL {
	const activityAt = sql`(timestamptz 'epoch' + ${activityMicros}::bigint * interval '1 microsecond')`;
	return sql`(${tribe.lastActivityAt}, ${tribe.id}) < (${activityAt}, ${tribeId})`;
}

async function describeSeeds(
	seeds: readonly TribeSeed[],
	locale: string,
	seedTypes: SeedTypes,
): Promise<(seed: TribeSeed) => SeedDescription | undefined> {
	const idsByType = Map.groupBy(seeds, ({ type }) => type);
	const described = new Map(
		await Promise.all(
			[...idsByType].map(
				async ([type, ofType]) =>
					[
						type,
						await seedTypes.get(type)?.describe(
							ofType.map(({ id }) => id),
							locale,
						),
					] as const,
			),
		),
	);
	return ({ type, id }) => described.get(type)?.get(id);
}

export async function listJoinedTribes(
	reader: { userId: string; locale: string; highestAdmitted: AgeLevel },
	cursor?: string,
	seedTypes: SeedTypes = registeredSeedTypes,
): Promise<JoinedTribePage> {
	const { userId, locale, highestAdmitted } = reader;
	const position = cursor ? readPosition(cursor) : null;
	const rows = await db
		.select({
			tribeId: tribe.id,
			seed: { type: tribe.seedType, id: tribe.seedId },
			communityAgeLevel: tribe.communityAgeLevel,
			joinedAt: tribeMember.joinedAt,
			lastActivityAt: tribe.lastActivityAt,
			activityMicros: sql<string>`(extract(epoch from ${tribe.lastActivityAt}) * 1000000)::bigint::text`,
			hasNews: sql<boolean>`${tribe.lastActivityAt} > ${tribeMember.lastVisitedAt}`,
			isFollowing: sql<boolean>`${tribeFollow.userId} IS NOT NULL`,
		})
		.from(tribeMember)
		.innerJoin(tribe, eq(tribe.id, tribeMember.tribeId))
		.leftJoin(tribeFollow, and(eq(tribeFollow.tribeId, tribe.id), eq(tribeFollow.userId, userId)))
		.where(and(eq(tribeMember.userId, userId), position ? after(position) : undefined))
		.orderBy(desc(tribe.lastActivityAt), desc(tribe.id))
		.limit(TRIBES_PER_ACCOUNT_PAGE + 1);

	const shown = rows.slice(0, TRIBES_PER_ACCOUNT_PAGE);
	const descriptionOf = await describeSeeds(
		shown.map(({ seed }) => seed),
		locale,
		seedTypes,
	);
	const last = shown.at(-1);
	return {
		tribes: shown.map((row) => {
			const description = descriptionOf(row.seed);
			const isOpenToReader =
				description !== undefined &&
				admitsAgeLevel(effectiveAgeLevel(description.authorAgeLevel, row.communityAgeLevel), highestAdmitted);
			return {
				seed: row.seed,
				link: isOpenToReader ? { title: description.title, href: description.href } : null,
				joinedAt: row.joinedAt.toISOString(),
				lastActivityAt: row.lastActivityAt.toISOString(),
				hasNews: isOpenToReader && row.hasNews,
				isFollowing: row.isFollowing,
			};
		}),
		nextCursor: last && rows.length > shown.length ? encodePosition(last) : null,
	};
}

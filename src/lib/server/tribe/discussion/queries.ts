import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import {
	tribe,
	tribeAgeVote,
	tribeFollow,
	tribeMember,
	tribePost,
	tribeRating,
} from '#lib/server/db/schema/tribe/index.ts';
import { TRIBE_POSTS_PER_PAGE, type TribeCountsBySeedId, type TribePostPage } from '#lib/tribe/discussion.ts';
import type { TribeOpening } from '#lib/tribe/opening.ts';
import { averageStars } from '#lib/tribe/rating.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { seedIs } from '../age/community-age-level.ts';
import { admitTribeReader } from '../age/index.ts';
import { registeredSeedTypes } from '../registered-seed-types.ts';
import { SeedRefusedError, type SeedType } from '../seed-types.ts';
import { admitToDiscussion, type TribeReader } from './admission.ts';
import { createdAtMicros, olderThanCursor, postCursor } from './post-cursor.ts';
import { postColumns, toPublicPost } from './public-post.ts';

const NOBODY = '';

function registeredSeedType(type: string): SeedType {
	const seedType = registeredSeedTypes.get(type);
	if (!seedType) throw new SeedRefusedError('unknown_seed_type');
	return seedType;
}

async function readPostPage(seed: TribeSeed, viewerId: string | null, cursor?: string): Promise<TribePostPage> {
	const tribeOfSeed = db.select({ id: tribe.id }).from(tribe).where(seedIs(seed));
	const rows = await db
		.select({ ...postColumns, authorName: user.name, createdAtMicros })
		.from(tribePost)
		.innerJoin(user, eq(user.id, tribePost.authorId))
		.where(
			and(
				eq(tribePost.tribeId, tribeOfSeed),
				isNull(tribePost.deletedAt),
				cursor ? olderThanCursor(cursor) : undefined,
			),
		)
		.orderBy(desc(tribePost.createdAt), desc(tribePost.id))
		.limit(TRIBE_POSTS_PER_PAGE + 1);

	const shown = rows.slice(0, TRIBE_POSTS_PER_PAGE);
	const oldest = shown.at(-1);
	return {
		posts: shown.map((row) => toPublicPost(row, viewerId)),
		nextCursor: oldest && rows.length > shown.length ? postCursor(oldest) : null,
	};
}

async function readStanding(seed: TribeSeed, viewerId: string | null): Promise<Omit<TribeOpening, 'discussion'>> {
	const reader = viewerId ?? NOBODY;
	const [row] = await db
		.select({
			tribe,
			memberId: tribeMember.userId,
			followerId: tribeFollow.userId,
			stars: tribeRating.stars,
			ageVote: tribeAgeVote.ageLevel,
		})
		.from(tribe)
		.leftJoin(tribeMember, and(eq(tribeMember.tribeId, tribe.id), eq(tribeMember.userId, reader)))
		.leftJoin(tribeFollow, and(eq(tribeFollow.tribeId, tribe.id), eq(tribeFollow.userId, reader)))
		.leftJoin(tribeRating, and(eq(tribeRating.tribeId, tribe.id), eq(tribeRating.userId, reader)))
		.leftJoin(tribeAgeVote, and(eq(tribeAgeVote.tribeId, tribe.id), eq(tribeAgeVote.userId, reader)))
		.where(seedIs(seed));

	return {
		summary: row
			? {
					memberCount: row.tribe.memberCount,
					postCount: row.tribe.postCount,
					ratingCount: row.tribe.ratingCount,
					averageStars: averageStars(row.tribe),
					communityAgeLevel: row.tribe.communityAgeLevel,
					lastActivityAt: row.tribe.lastActivityAt.toISOString(),
				}
			: null,
		viewer: viewerId
			? {
					isMember: Boolean(row?.memberId),
					isFollowing: Boolean(row?.followerId),
					stars: row?.stars ?? null,
					ageVote: row?.ageVote ?? null,
				}
			: null,
	};
}

export async function readTribeOpening(seed: TribeSeed, { viewerId, locale }: TribeReader): Promise<TribeOpening> {
	const seedType = registeredSeedType(seed.type);
	const described = await seedType.describe([seed.id], locale);
	const description = described.get(seed.id);
	if (!description) throw new SeedRefusedError('seed_not_found');
	await admitTribeReader({ seed, authorAgeLevel: description.authorAgeLevel, viewerId });

	const [standing, discussion] = await Promise.all([
		readStanding(seed, viewerId),
		seedType.actions.includes('discussion') ? readPostPage(seed, viewerId) : null,
	]);
	return { ...standing, discussion };
}

export async function listTribePosts(
	{ seed, cursor }: { seed: TribeSeed; cursor?: string },
	reader: TribeReader,
): Promise<TribePostPage> {
	await admitToDiscussion(seed, reader);
	return readPostPage(seed, reader.viewerId, cursor);
}

export async function countTribes(seedType: string, seedIds: readonly string[]): Promise<TribeCountsBySeedId> {
	registeredSeedType(seedType);
	const rows = await db
		.select({ seedId: tribe.seedId, memberCount: tribe.memberCount, postCount: tribe.postCount })
		.from(tribe)
		.where(and(eq(tribe.seedType, seedType), inArray(tribe.seedId, [...seedIds])));
	return Object.fromEntries(rows.map(({ seedId, ...counts }) => [seedId, counts]));
}

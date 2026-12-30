import { and, desc, eq, isNotNull, ne, or, type SQL, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeRating } from '#lib/server/db/schema/tribe/index.ts';
import { CRITIQUES_PER_PAGE, type CritiquePage, type PublicCritique } from '#lib/tribe/rating.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

interface CritiquePosition {
	updatedAt: string;
	id: string;
}

const ISO_INSTANT = /^[12]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function encodePosition({ updatedAt, id }: CritiquePosition): string {
	return Buffer.from(JSON.stringify([updatedAt, id])).toString('base64url');
}

function decodePosition(cursor: string): CritiquePosition | null {
	try {
		const [updatedAt, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
		if (typeof updatedAt !== 'string' || !ISO_INSTANT.test(updatedAt) || Number.isNaN(Date.parse(updatedAt)))
			return null;
		if (typeof id !== 'string' || !/^\w{1,64}$/.test(id)) return null;
		return { updatedAt: new Date(updatedAt).toISOString(), id };
	} catch {
		return null;
	}
}

async function readCritiques(viewerId: string | undefined, limit: number, ...conditions: (SQL | undefined)[]) {
	const rows = await db
		.select({
			ratingId: tribeRating.id,
			userId: tribeRating.userId,
			authorName: user.name,
			stars: tribeRating.stars,
			critique: tribeRating.critique,
			status: tribeRating.critiqueStatus,
			updatedAt: tribeRating.updatedAt,
		})
		.from(tribeRating)
		.innerJoin(tribe, eq(tribe.id, tribeRating.tribeId))
		.innerJoin(user, eq(user.id, tribeRating.userId))
		.where(and(...conditions))
		.orderBy(desc(tribeRating.updatedAt), desc(tribeRating.id))
		.limit(limit);
	return rows.map(
		({ userId, updatedAt, ...row }): PublicCritique => ({
			...row,
			isOwn: userId === viewerId,
			updatedAt: updatedAt.toISOString(),
		}),
	);
}

export async function listCritiques(params: {
	seed: TribeSeed;
	cursor?: string;
	viewerId?: string;
}): Promise<CritiquePage> {
	const { seed, viewerId } = params;
	const after = params.cursor ? decodePosition(params.cursor) : null;
	const aboutSeed = and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id));

	const [own, others] = await Promise.all([
		viewerId && !after
			? readCritiques(
					viewerId,
					1,
					aboutSeed,
					eq(tribeRating.userId, viewerId),
					or(isNotNull(tribeRating.critique), ne(tribeRating.critiqueStatus, 'visible')),
				)
			: [],
		readCritiques(
			viewerId,
			CRITIQUES_PER_PAGE + 1,
			aboutSeed,
			isNotNull(tribeRating.critique),
			eq(tribeRating.critiqueStatus, 'visible'),
			viewerId ? ne(tribeRating.userId, viewerId) : undefined,
			after
				? sql`(${tribeRating.updatedAt}, ${tribeRating.id}) < (${after.updatedAt}::timestamptz, ${after.id})`
				: undefined,
		),
	]);

	const page = others.slice(0, CRITIQUES_PER_PAGE);
	const last = page.at(-1);
	return {
		critiques: [...own, ...page],
		nextCursor:
			others.length > page.length && last ? encodePosition({ updatedAt: last.updatedAt, id: last.ratingId }) : null,
	};
}

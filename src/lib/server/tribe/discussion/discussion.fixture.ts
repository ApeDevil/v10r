import { and, eq, isNull } from 'drizzle-orm';
import type { DbHandle } from '#lib/server/db/index.ts';
import { tribe, tribeMember, tribePost } from '#lib/server/db/schema/tribe/index.ts';
import { createSeedTypes, type SeedDescription } from '../seed-types.ts';

const describedSeeds = new Map<string, SeedDescription>(
	(
		[
			['comments', 0],
			['drafts', 0],
			['adults-only', 18],
		] as const
	).map(([id, authorAgeLevel]) => [id, { title: id, href: `/${id}`, authorId: null, authorAgeLevel }]),
);

export const testSeedTypes = createSeedTypes([
	{ type: 'pattern', actions: ['discussion', 'rating', 'follow'], describe: async () => describedSeeds },
	{ type: 'silent', actions: ['rating'], describe: async () => describedSeeds },
]);

export async function countedAndActual(db: DbHandle) {
	const tribes = await db.select().from(tribe).orderBy(tribe.seedId);
	return Promise.all(
		tribes.map(async ({ id, seedId, memberCount, postCount }) => ({
			seedId,
			counted: { memberCount, postCount },
			actual: {
				memberCount: await db.$count(tribeMember, eq(tribeMember.tribeId, id)),
				postCount: await db.$count(
					tribePost,
					and(eq(tribePost.tribeId, id), eq(tribePost.status, 'visible'), isNull(tribePost.deletedAt)),
				),
			},
		})),
	);
}

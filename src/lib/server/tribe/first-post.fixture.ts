import { eq, sql } from 'drizzle-orm';
import { createId } from '#lib/server/db/id.ts';
import type { DbHandle } from '#lib/server/db/index.ts';
import { tribe, tribePost } from '#lib/server/db/schema/tribe/index.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { joinTribe } from './open-tribe.ts';

export async function writeFirstPost(
	tx: DbHandle,
	seed: TribeSeed,
	authorId: string,
	tribeFor: (tx: DbHandle, seed: TribeSeed) => Promise<string>,
): Promise<void> {
	const tribeId = await tribeFor(tx, seed);
	await joinTribe(tx, tribeId, authorId);
	await tx.insert(tribePost).values({
		id: createId.tribePost(),
		tribeId,
		authorId,
		body: `First words of ${authorId}`,
		clientNonce: 'aaaa-bbbb',
	});
	await tx
		.update(tribe)
		.set({ postCount: sql`${tribe.postCount} + 1` })
		.where(eq(tribe.id, tribeId));
}

import { sql } from 'drizzle-orm';
import { createId } from '#lib/server/db/id.ts';
import type { DbHandle } from '#lib/server/db/index.ts';
import { tribe, tribeMember } from '#lib/server/db/schema/tribe/index.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

export async function openTribe(tx: DbHandle, seed: TribeSeed): Promise<string> {
	const lockExistingRow = { postCount: sql`${tribe.postCount}` };
	const [opened] = await tx
		.insert(tribe)
		.values({ id: createId.tribe(), seedType: seed.type, seedId: seed.id })
		.onConflictDoUpdate({ target: [tribe.seedType, tribe.seedId], set: lockExistingRow })
		.returning({ id: tribe.id });
	return opened.id;
}

export async function joinTribe(tx: DbHandle, tribeId: string, userId: string): Promise<{ joined: boolean }> {
	const added = await tx
		.insert(tribeMember)
		.values({ tribeId, userId })
		.onConflictDoNothing()
		.returning({ userId: tribeMember.userId });
	if (added.length === 0) return { joined: false };
	await tx
		.update(tribe)
		.set({ memberCount: sql`${tribe.memberCount} + 1` })
		.where(sql`${tribe.id} = ${tribeId}`);
	return { joined: true };
}

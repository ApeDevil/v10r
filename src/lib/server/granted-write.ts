import { and, eq, isNull } from 'drizzle-orm';
import type { DbHandle } from '#lib/server/db/index.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';

type HeldRight = Pick<typeof grant.$inferSelect, 'userId' | 'kind'>;
type Transaction = Parameters<Parameters<DbHandle['transaction']>[0]>[0];

export type GrantedWrite<T> = { granted: true; written: T } | { granted: false };

/**
 * Runs `write` only while the right is held, and keeps it held until the write commits.
 *
 * `FOR SHARE` is the weakest lock that a revocation waits for: it changes no key column, so
 * `FOR KEY SHARE` lets it pass. Read committed makes a writer that waited see the revocation as a
 * missing row; under a stricter isolation level the same wait ends in error 40001 instead.
 */
export async function writeWhileGranted<T>(
	handle: DbHandle,
	{ userId, kind }: HeldRight,
	write: (tx: Transaction) => Promise<T>,
): Promise<GrantedWrite<T>> {
	return handle.transaction(
		async (tx) => {
			const held = await tx
				.select({ id: grant.id })
				.from(grant)
				.where(and(eq(grant.userId, userId), eq(grant.kind, kind), isNull(grant.revokedAt)))
				.for('share');
			if (held.length === 0) return { granted: false };
			return { granted: true, written: await write(tx) };
		},
		{ isolationLevel: 'read committed' },
	);
}

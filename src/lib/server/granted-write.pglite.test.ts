import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});

const { db } = await import('#lib/server/db/index.ts');
const { writeWhileGranted } = await import('./granted-write');

const WRITER = makeUser({ id: 'writer-1' });
const STRANGER = makeUser({ id: 'stranger-1' });
const right = { userId: WRITER.id, kind: 'blog-author' as const };

const rename = (name: string) => (tx: Pick<typeof db, 'update'>) =>
	tx.update(user).set({ name }).where(eq(user.id, STRANGER.id)).returning({ name: user.name });
const storedName = async () =>
	(await db.select({ name: user.name }).from(user).where(eq(user.id, STRANGER.id)))[0].name;

beforeEach(async () => {
	await db.delete(grant);
	await db.delete(user);
	await db.insert(user).values([WRITER, STRANGER]);
	await db.insert(grant).values({ id: 'grt_writer', ...right, grantedBy: WRITER.id });
});

describe('writeWhileGranted, one connection', () => {
	it('writes for a holder of the right and returns what was written', async () => {
		expect(await writeWhileGranted(db, right, rename('changed'))).toEqual({
			granted: true,
			written: [{ name: 'changed' }],
		});
		expect(await storedName()).toBe('changed');
	});

	it.each([
		['someone who never had it', async () => ({ ...right, userId: STRANGER.id })],
		[
			'someone whose right was revoked',
			async () => {
				await db.update(grant).set({ revokedAt: new Date(), revokedBy: STRANGER.id, revokedByAttribution: 'known' });
				return right;
			},
		],
	])('does not start the write for %s', async (_who, arrange) => {
		const asked = await arrange();
		const write = vi.fn(rename('changed'));

		expect(await writeWhileGranted(db, asked, write)).toEqual({ granted: false });
		expect(write).not.toHaveBeenCalled();
		expect(await storedName()).toBe(STRANGER.name);
	});

	it('leaves nothing behind when the write fails', async () => {
		const failing = writeWhileGranted(db, right, async (tx) => {
			await rename('changed')(tx);
			throw new Error('write failed');
		});

		await expect(failing).rejects.toThrow('write failed');
		expect(await storedName()).toBe(STRANGER.name);
	});
});

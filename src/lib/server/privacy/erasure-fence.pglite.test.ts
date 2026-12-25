/**
 * Account erasure's concurrency and honesty contract:
 * - a withdrawal fence retires every document before any derived data is deleted;
 * - a graph write that may still land (a live lease) stops the erasure for a retry;
 * - a missing graph configuration never stands in for "the graph holds nothing";
 * - a document that could reach the graph after the sweep aborts the final transaction;
 * - a failed object delete stops the erasure before the keys are lost;
 * - every stop leaves the account in place and says so, and a retry completes.
 *
 * Real PGlite; Neo4j and object storage are fakes (orchestration, not Cypher).
 */
import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { document } from '#lib/server/db/schema/retrieval/document.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const fake = {
	configured: true,
	graphDown: false,
	/** Runs inside the graph sweep: what a concurrent request does meanwhile. */
	duringSweep: null as null | (() => Promise<void>),
	sweeps: 0,
	objectFails: false,
	pictureFails: false,
	/** Runs inside the object sweep: an upload committing meanwhile. */
	duringObjectDelete: null as null | (() => Promise<void>),
	deletedKeys: [] as string[],
};
vi.mock('#lib/server/graph/index.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/graph/index.ts')>()),
	graphConfigured: () => fake.configured,
	deleteUserGraph: async () => {
		if (fake.graphDown) throw new Error('Neo4j unreachable');
		fake.sweeps++;
		await fake.duringSweep?.();
	},
}));
vi.mock('#lib/server/store/index.ts', () => ({
	BUCKET: 'synthetic',
	ownAvatarKey: (_userId: string, image: string | null) => image?.slice(1) ?? null,
	s3: {
		send: async ({ input }: { input: { Key: string } }) => {
			if (fake.pictureFails) throw new Error('R2 down');
			fake.deletedKeys.push(input.Key);
		},
	},
}));
vi.mock('#lib/server/store/image.ts', () => ({
	deleteImagemetaObject: async (key: string) => {
		if (fake.objectFails) throw new Error('R2 down');
		fake.deletedKeys.push(key);
		const during = fake.duringObjectDelete;
		fake.duringObjectDelete = null;
		await during?.();
	},
}));

const { db } = await import('#lib/server/db/index.ts');
const { deleteUserData, ErasureIncompleteError } = await import('./mutations');
const { imageAsset } = await import('#lib/server/db/schema/showcase/image-metadata.ts');

const ERASED = 'usr_erased';

async function seedDoc(id: string, values: Partial<typeof document.$inferInsert> = {}) {
	await db.insert(document).values({
		id,
		userId: ERASED,
		title: id,
		source: 'upload',
		contentHash: `h_${id}`,
		status: 'ready',
		graphMirror: 'written',
		...values,
	});
}

const accountExists = async () => (await db.select().from(user).where(eq(user.id, ERASED))).length === 1;
const liveDocs = async () =>
	(await db.select({ id: document.id, deletedAt: document.deletedAt }).from(document)).filter((d) => !d.deletedAt);

beforeEach(async () => {
	await db.delete(user);
	await db.insert(user).values({ id: ERASED, name: 'Erased', email: 'erased@example.com' });
	Object.assign(fake, {
		configured: true,
		graphDown: false,
		duringSweep: null,
		sweeps: 0,
		objectFails: false,
		pictureFails: false,
		duringObjectDelete: null,
		deletedKeys: [],
	});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(async () => {
	await testClient?.close();
});

describe('the withdrawal fence comes first', () => {
	it('retires every document before the graph is swept, then erases', async () => {
		await seedDoc('doc_a');
		await seedDoc('doc_b', { source: 'desk', graphMirror: 'skipped' });
		fake.duringSweep = async () => {
			expect(await liveDocs()).toEqual([]);
		};
		await deleteUserData(ERASED);
		expect(fake.sweeps).toBe(1);
		expect(await accountExists()).toBe(false);
	});
});

describe('every stop is honest and retryable', () => {
	it('Neo4j unreachable: stops after the fence, the account stays, a retry completes', async () => {
		await seedDoc('doc_a');
		fake.graphDown = true;
		const err = await deleteUserData(ERASED).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(ErasureIncompleteError);
		expect(err).toMatchObject({ stage: 'graph_unreachable' });
		// Honest: the account exists, but its documents are already withdrawn.
		expect((err as Error).message).toMatch(/still exists/);
		expect((err as Error).message).toMatch(/may already have been removed/);
		expect(await accountExists()).toBe(true);
		expect(await liveDocs()).toEqual([]);
		fake.graphDown = false;
		await deleteUserData(ERASED);
		expect(await accountExists()).toBe(false);
	});

	it('no graph configuration does not prove the graph is empty', async () => {
		fake.configured = false;
		await seedDoc('doc_legacy', { graphMirror: null });
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'graph_unconfigured' });
		expect(await accountExists()).toBe(true);
	});

	it('no graph configuration and nothing ever mirrored: erases', async () => {
		fake.configured = false;
		await seedDoc('doc_desk', { source: 'desk', graphMirror: 'skipped' });
		await deleteUserData(ERASED);
		expect(await accountExists()).toBe(false);
	});

	it('a graph write still holding its lease stops the erasure before the sweep', async () => {
		await seedDoc('doc_w', { graphMirror: 'writing', graphWriteLeaseUntil: new Date(Date.now() + 60_000) });
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'write_in_flight' });
		expect(fake.sweeps).toBe(0);
		expect(await accountExists()).toBe(true);
	});

	it('an expired lease is not proof the write stopped: within the settle margin the erasure waits', async () => {
		// The lease ended a minute ago; the remote statement may still commit.
		await seedDoc('doc_x', { graphMirror: 'writing', graphWriteLeaseUntil: new Date(Date.now() - 60_000) });
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'write_in_flight' });
		expect(fake.sweeps).toBe(0);
		expect(await accountExists()).toBe(true);
	});

	it('an uncertain write (failed, answer lost) holds the erasure until its settle deadline', async () => {
		const { GRAPH_WRITE_SETTLE_MS } = await import('#lib/server/retrieval-shared/graph-write-config.ts');
		// The writer recorded `failed`, but its last statement's answer was lost: the lease stays.
		await seedDoc('doc_u', { graphMirror: 'failed', graphWriteLeaseUntil: new Date(Date.now() - 60_000) });
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'write_in_flight' });
		expect(fake.sweeps).toBe(0);
		expect(await accountExists()).toBe(true);
		await db
			.update(document)
			.set({ graphWriteLeaseUntil: new Date(Date.now() - GRAPH_WRITE_SETTLE_MS - 60_000) })
			.where(eq(document.id, 'doc_u'));
		await deleteUserData(ERASED);
		expect(fake.sweeps).toBe(1);
		expect(await accountExists()).toBe(false);
	});

	it('a lease that ended beyond the settle margin no longer holds the erasure', async () => {
		const { GRAPH_WRITE_SETTLE_MS } = await import('#lib/server/retrieval-shared/graph-write-config.ts');
		await seedDoc('doc_old', {
			graphMirror: 'writing',
			graphWriteLeaseUntil: new Date(Date.now() - GRAPH_WRITE_SETTLE_MS - 60_000),
		});
		await deleteUserData(ERASED);
		expect(fake.sweeps).toBe(1);
		expect(await accountExists()).toBe(false);
	});

	it('an object stored after the sweep aborts the final transaction; the retry deletes it', async () => {
		await db
			.insert(imageAsset)
			.values({ userId: ERASED, storageKey: 'images/k1', mimeType: 'image/webp', fileSize: 1 });
		fake.duringObjectDelete = async () => {
			await db
				.insert(imageAsset)
				.values({ userId: ERASED, storageKey: 'images/k2', mimeType: 'image/webp', fileSize: 1 });
		};
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'objects' });
		expect(await accountExists()).toBe(true);
		expect((await db.select().from(imageAsset)).map((r) => r.storageKey).sort()).toEqual(['images/k1', 'images/k2']);
		await deleteUserData(ERASED);
		expect(fake.deletedKeys).toContain('images/k2');
		expect(await accountExists()).toBe(false);
	});

	it('a document that arrives after the fence aborts the final transaction; the retry fences it too', async () => {
		fake.duringSweep = async () => {
			// A request that passed authentication before the fence inserts an upload now.
			if (fake.sweeps === 1) await seedDoc('doc_late', { graphMirror: 'writing' });
		};
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'write_in_flight' });
		expect(await accountExists()).toBe(true);
		await deleteUserData(ERASED);
		expect(fake.sweeps).toBe(2);
		expect(await accountExists()).toBe(false);
	});

	it('a failed object delete stops the erasure while the keys still exist', async () => {
		await db
			.insert(imageAsset)
			.values({ userId: ERASED, storageKey: 'images/k1', mimeType: 'image/webp', fileSize: 1 });
		fake.objectFails = true;
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'objects' });
		expect(await accountExists()).toBe(true);
		expect((await db.select().from(imageAsset)).length).toBe(1);
		fake.objectFails = false;
		await deleteUserData(ERASED);
		expect(await accountExists()).toBe(false);
	});

	it('a profile picture that could not be deleted stops the erasure while the account still points at it', async () => {
		await db
			.update(user)
			.set({ image: `/avatars/${ERASED}.png` })
			.where(eq(user.id, ERASED));
		fake.pictureFails = true;
		await expect(deleteUserData(ERASED)).rejects.toMatchObject({ stage: 'objects' });
		expect(await accountExists()).toBe(true);
		fake.pictureFails = false;
		await deleteUserData(ERASED);
		expect(fake.deletedKeys).toEqual([`avatars/${ERASED}.png`]);
		expect(await accountExists()).toBe(false);
	});
});

/**
 * Document retirement against real Postgres rows (PGlite): logical retirement is atomic and
 * immediate, the graph cleanup obligation is durable and observable, a failed or partial
 * cleanup stays open and is retried, completion needs an empty read-back taken at an unchanged
 * generation with no live write lease, a delayed ingest cannot bring a retired copy back,
 * concurrent replacements keep the newest copy, the mirror state follows the lifecycle (CHECK),
 * and owners never touch each other's documents.
 *
 * Neo4j is replaced by a fake here: it verifies the orchestration (what is asked of the graph
 * and what is recorded), not Cypher behavior. The Cypher itself is rehearsed against a real
 * Neo4j in `graph/retrieval/mutations.neo4j.test.ts`.
 */
import type { PGlite } from '@electric-sql/pglite';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { chunk, document } from '#lib/server/db/schema/retrieval/index.ts';
import { retentionDays } from '#lib/server/retention/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

/** The graph fake: what each document still has in "Neo4j", and whether Neo4j answers. */
const graph = { down: false, stuck: new Set<string>(), held: new Set<string>(), deletes: [] as string[] };
vi.mock('#lib/server/graph/retrieval/mutations.ts', () => ({
	deleteDocumentGraph: vi.fn(async (documentId: string) => {
		if (graph.down) throw new Error('Neo4j unreachable');
		graph.deletes.push(documentId);
		if (!graph.stuck.has(documentId)) graph.held.delete(documentId);
	}),
	documentGraphRemains: vi.fn(async (documentId: string) => {
		if (graph.down) throw new Error('Neo4j unreachable');
		return { chunks: graph.held.has(documentId) ? 2 : 0, entities: 0, relationships: 0 };
	}),
}));

const { db } = await import('#lib/server/db/index.ts');
const { retireDocuments, retireDocumentAsAdmin, settleGraphCleanups } = await import('./retirement');
const { listGraphLiveDocuments } = await import('#lib/server/db/retrieval/queries.ts');
const {
	claimGraphWrite,
	closeGraphCleanup,
	listPendingGraphCleanups,
	observeGraphCleanup,
	recordGraphMirror,
	reopenFailedGraphWrite,
} = await import('#lib/server/db/retrieval/mutations.ts');
const { GRAPH_WRITE_SETTLE_MS } = await import('#lib/server/retrieval-shared/graph-write-config.ts');
const { settleGraphCleanup } = await import('./retirement');
const { retrievalRetention } = await import('#lib/server/jobs/retrieval-retention.ts');

const OWNER = 'usr_retire_owner';
const OTHER = 'usr_retire_other';

type Mirror = 'skipped' | 'writing' | 'written' | 'failed' | 'pending_removal' | 'removed' | null;

/** Graph-live ids of these owners, as every graph read receives them. */
const graphLive = async (owners: string[]) =>
	(await listGraphLiveDocuments(owners, ['upload'])).map((r) => r.id).sort();

async function seed(
	id: string,
	opts: {
		owner?: string;
		sourceUri?: string;
		status?: 'processing' | 'ready';
		graphMirror?: Mirror;
		createdAt?: Date;
	} = {},
) {
	const owner = opts.owner ?? OWNER;
	await db.insert(document).values({
		id,
		userId: owner,
		title: `Doc ${id}`,
		source: 'upload',
		sourceUri: opts.sourceUri ?? null,
		contentHash: `h_${id}`,
		status: opts.status ?? 'ready',
		graphMirror: opts.graphMirror === undefined ? 'written' : opts.graphMirror,
		...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
	});
	await db.insert(chunk).values({
		id: `c_${id}`,
		documentId: id,
		userId: owner,
		level: 'section',
		position: 0,
		content: `private text of ${id}`,
		tokenCount: 3,
		contentHash: `ch_${id}`,
	});
	if (opts.graphMirror !== 'skipped') graph.held.add(id);
}

async function row(id: string) {
	const [r] = await db
		.select({
			deletedAt: document.deletedAt,
			graphMirror: document.graphMirror,
			graphWriteLeaseUntil: document.graphWriteLeaseUntil,
		})
		.from(document)
		.where(eq(document.id, id));
	return r;
}

async function chunksOf(id: string) {
	return (await db.select({ id: chunk.id }).from(chunk).where(eq(chunk.documentId, id))).length;
}

beforeEach(async () => {
	await db.delete(user); // cascades documents and chunks
	await db.insert(user).values([
		{ id: OWNER, name: 'Owner', email: 'owner@example.com' },
		{ id: OTHER, name: 'Other', email: 'other@example.com' },
	]);
	graph.down = false;
	graph.stuck.clear();
	graph.held.clear();
	graph.deletes.length = 0;
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterAll(async () => {
	await testClient?.close();
});

describe('logical retirement', () => {
	it('tombstones the document and deletes its chunks in one step, then cleans and verifies the graph', async () => {
		await seed('doc_a');
		expect(await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' })).toEqual(['doc_a']);
		expect((await row('doc_a'))?.deletedAt).toBeInstanceOf(Date);
		expect(await chunksOf('doc_a')).toBe(0);
		expect((await row('doc_a'))?.graphMirror).toBe('removed');
		expect(graph.held.has('doc_a')).toBe(false);
	});

	it('takes content out of retrieval even when Neo4j is down, and keeps the obligation open', async () => {
		await seed('doc_a');
		graph.down = true;
		expect(await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' })).toEqual(['doc_a']);
		expect(await chunksOf('doc_a')).toBe(0);
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		// Every graph read now excludes it: it is no longer among the live graph documents.
		expect(await graphLive([OWNER])).toEqual([]);
	});

	it('does not open an obligation for a document that was never mirrored', async () => {
		await seed('doc_desk', { graphMirror: 'skipped' });
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_desk' });
		expect((await row('doc_desk'))?.graphMirror).toBe('skipped');
		expect(graph.deletes).toEqual([]);
	});

	it('treats a document from before the column existed as possibly mirrored', async () => {
		await seed('doc_legacy', { graphMirror: null });
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_legacy' });
		expect(graph.deletes).toEqual(['doc_legacy']);
		expect((await row('doc_legacy'))?.graphMirror).toBe('removed');
	});

	it('is idempotent: a second retirement finds nothing and asks nothing of the graph', async () => {
		await seed('doc_a');
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		graph.deletes.length = 0;
		expect(await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' })).toEqual([]);
		expect(graph.deletes).toEqual([]);
	});

	it('never retires another owner’s document', async () => {
		await seed('doc_other', { owner: OTHER });
		expect(await retireDocuments({ ownerId: OWNER, documentId: 'doc_other' })).toEqual([]);
		expect((await row('doc_other'))?.deletedAt).toBeNull();
		expect(await chunksOf('doc_other')).toBe(1);
	});

	it('retires every older live copy of a source, including one still being ingested, except the kept one', async () => {
		const at = (s: number) => new Date(Date.UTC(2026, 10, 30, 10, 0, s));
		await seed('doc_v1', { sourceUri: 'desk_file_f1', createdAt: at(1) });
		await seed('doc_v2', { sourceUri: 'desk_file_f1', status: 'processing', graphMirror: null, createdAt: at(2) });
		await seed('doc_v3', { sourceUri: 'desk_file_f1', createdAt: at(3) });
		await seed('doc_theirs', { owner: OTHER, sourceUri: 'desk_file_f1' });
		const retired = await retireDocuments({ ownerId: OWNER, sourceUri: 'desk_file_f1', keepDocumentId: 'doc_v3' });
		expect(retired.sort()).toEqual(['doc_v1', 'doc_v2']);
		expect((await row('doc_v3'))?.deletedAt).toBeNull();
		expect((await row('doc_theirs'))?.deletedAt).toBeNull();
	});

	it('the admin door retires a document of any owner', async () => {
		await seed('doc_other', { owner: OTHER });
		expect(await retireDocumentAsAdmin('doc_other')).toEqual({ title: 'Doc doc_other' });
		expect(await chunksOf('doc_other')).toBe(0);
		expect(await retireDocumentAsAdmin('doc_other')).toBeNull();
	});
});

describe('cleanup obligation', () => {
	it('stays open on a partial cleanup and closes only after an empty read-back', async () => {
		await seed('doc_a');
		graph.stuck.add('doc_a');
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		graph.stuck.clear();
		expect(await settleGraphCleanups()).toBe(1);
		expect((await row('doc_a'))?.graphMirror).toBe('removed');
		expect(await graphLive([OWNER])).toEqual([]);
	});

	it('the job retries after an outage and is a no-op once everything is closed', async () => {
		await seed('doc_a');
		await seed('doc_b');
		graph.down = true;
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_b' });
		expect(await settleGraphCleanups()).toBe(0);
		graph.down = false;
		expect(await settleGraphCleanups()).toBe(2);
		expect(await settleGraphCleanups()).toBe(0);
	});

	it('retention keeps a tombstone whose obligation is open, and removes a closed one', async () => {
		const old = new Date(Date.now() - (retentionDays('retrieval-trash') + 5) * 86_400_000);
		await seed('doc_open');
		await seed('doc_closed');
		graph.down = true;
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_open' });
		graph.down = false;
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_closed' });
		await db.update(document).set({ deletedAt: old }).where(eq(document.userId, OWNER));
		expect(await retrievalRetention()).toBe(1);
		expect(await row('doc_open')).toBeDefined();
		expect(await row('doc_closed')).toBeUndefined();
	});

	it('a graph write that lands after the document was retired reopens the obligation', async () => {
		await seed('doc_a', { graphMirror: 'writing' });
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		expect((await row('doc_a'))?.graphMirror).toBe('removed');
		// The slow ingest's graph write finishes now: it must not be recorded as the live mirror.
		expect(await recordGraphMirror('doc_a', 'written')).toBe(false);
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		expect(
			await db
				.select({ id: document.id })
				.from(document)
				.where(and(eq(document.id, 'doc_a'), eq(document.graphMirror, 'written'))),
		).toEqual([]);
	});
});

describe('concurrent replacements of one source', () => {
	it('never retire each other: the newest copy survives whichever finishes first', async () => {
		const at = (s: number) => new Date(Date.UTC(2026, 10, 30, 10, 0, s));
		await seed('doc_old', { sourceUri: 'desk_file_f2', createdAt: at(1) });
		await seed('doc_first', { sourceUri: 'desk_file_f2', createdAt: at(2) });
		await seed('doc_second', { sourceUri: 'desk_file_f2', createdAt: at(3) });
		// Both replacements published; each now retires "the others". The older one must not
		// retire the newer, or no copy would survive.
		expect(await retireDocuments({ ownerId: OWNER, sourceUri: 'desk_file_f2', keepDocumentId: 'doc_first' })).toEqual([
			'doc_old',
		]);
		expect(await retireDocuments({ ownerId: OWNER, sourceUri: 'desk_file_f2', keepDocumentId: 'doc_second' })).toEqual([
			'doc_first',
		]);
		expect((await row('doc_second'))?.deletedAt).toBeNull();
	});
});

describe('the write fence: no observation settles a write it did not see', () => {
	it('a retired document can no longer be claimed for a graph write', async () => {
		await seed('doc_a', { graphMirror: 'writing' });
		expect(await claimGraphWrite('doc_a', 60_000)).toBe(true);
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		expect(await claimGraphWrite('doc_a', 60_000)).toBe(false);
	});

	it('under a live lease, cleanup deletes but never closes; the write’s outcome reopens at a new generation', async () => {
		await seed('doc_a', { graphMirror: 'writing' });
		await claimGraphWrite('doc_a', 60_000);
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		expect(graph.deletes).toEqual(['doc_a']);
		expect(await settleGraphCleanup('doc_a')).toBe('leased');
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		// The writer lands data after those deletes, then records its outcome.
		graph.held.add('doc_a');
		expect(await recordGraphMirror('doc_a', 'written')).toBe(false);
		expect(await settleGraphCleanups()).toBe(1);
		expect((await row('doc_a'))?.graphMirror).toBe('removed');
		expect(graph.held.has('doc_a')).toBe(false);
	});

	it('an observation taken before a write’s outcome cannot close the reopened obligation', async () => {
		await seed('doc_a', { graphMirror: 'written' });
		graph.down = true;
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		graph.down = false;
		const [observed] = await listPendingGraphCleanups(10, 0);
		expect(observed).toMatchObject({ id: 'doc_a', writeLeased: false });
		// A write outcome lands between this worker's observation and its close.
		await recordGraphMirror('doc_a', 'written');
		expect(await closeGraphCleanup('doc_a', observed?.generation ?? -1, 0)).toBe(false);
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
	});

	it('a crashed writer’s lease expires and its settle margin passes, and only then can the obligation close', async () => {
		await seed('doc_a', { graphMirror: 'writing' });
		await claimGraphWrite('doc_a', 60_000);
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		// Expired, but its last statement may still commit: not settled yet.
		await db
			.update(document)
			.set({ graphWriteLeaseUntil: new Date(Date.now() - 1000) })
			.where(eq(document.id, 'doc_a'));
		await settleGraphCleanups();
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		await db
			.update(document)
			.set({ graphWriteLeaseUntil: new Date(Date.now() - GRAPH_WRITE_SETTLE_MS - 1000) })
			.where(eq(document.id, 'doc_a'));
		expect(await settleGraphCleanups()).toBe(1);
		expect((await row('doc_a'))?.graphMirror).toBe('removed');
	});

	it('two cleanup workers on one obligation close it once', async () => {
		await seed('doc_a');
		graph.down = true;
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		graph.down = false;
		const outcomes = await Promise.all([settleGraphCleanup('doc_a'), settleGraphCleanup('doc_a')]);
		expect(outcomes.filter((o) => o === 'removed').length).toBeGreaterThanOrEqual(1);
		expect((await row('doc_a'))?.graphMirror).toBe('removed');
	});

	it('retention never removes a tombstone whose writer may still write', async () => {
		const old = new Date(Date.now() - (retentionDays('retrieval-trash') + 5) * 86_400_000);
		await seed('doc_a', { graphMirror: 'writing' });
		await claimGraphWrite('doc_a', 60_000);
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		await db.update(document).set({ deletedAt: old }).where(eq(document.id, 'doc_a'));
		expect(await retrievalRetention()).toBe(0);
		expect(await row('doc_a')).toBeDefined();
	});
});

/**
 * R-1 (8D): a write whose answer was lost may still commit. Its lease, and so the settle
 * deadline, outlives the writer's own record of the failure.
 */
describe('an uncertain write keeps its settle deadline', () => {
	const lease = async (id: string) => (await row(id))?.graphWriteLeaseUntil ?? null;
	/** Move the lease into the past by `ms` (the clock passing). */
	const age = (id: string, ms: number) =>
		db
			.update(document)
			.set({ graphWriteLeaseUntil: new Date(Date.now() - ms) })
			.where(eq(document.id, id));

	it('a lost or timed-out answer is recorded failed and keeps the lease; a confirmed outcome releases it', async () => {
		await seed('doc_u', { graphMirror: 'writing' });
		await claimGraphWrite('doc_u', 60_000);
		const claimed = await lease('doc_u');
		expect(await recordGraphMirror('doc_u', 'uncertain')).toBe(true);
		expect((await row('doc_u'))?.graphMirror).toBe('failed');
		expect(await lease('doc_u')).toEqual(claimed);

		await seed('doc_c', { graphMirror: 'writing' });
		await claimGraphWrite('doc_c', 60_000);
		await recordGraphMirror('doc_c', 'failed');
		expect(await lease('doc_c')).toBeNull();
		await seed('doc_w', { graphMirror: 'writing' });
		await claimGraphWrite('doc_w', 60_000);
		await recordGraphMirror('doc_w', 'written');
		expect(await lease('doc_w')).toBeNull();
	});

	it('retirement racing an uncertain write: cleanup deletes but cannot close until the deadline passes', async () => {
		await seed('doc_a', { graphMirror: 'writing' });
		await claimGraphWrite('doc_a', 60_000);
		await recordGraphMirror('doc_a', 'uncertain');
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		expect(await lease('doc_a')).not.toBeNull();
		expect(await settleGraphCleanup('doc_a')).toBe('leased');
		// The lease ended, but the margin has not: the lost statement may still commit.
		await age('doc_a', 1000);
		expect(await settleGraphCleanup('doc_a')).toBe('leased');
		await age('doc_a', GRAPH_WRITE_SETTLE_MS + 1000);
		expect(await settleGraphCleanup('doc_a')).toBe('removed');
	});

	it('an uncertain outcome recorded after retirement reopens the obligation with the lease kept', async () => {
		await seed('doc_a', { graphMirror: 'writing' });
		await claimGraphWrite('doc_a', 60_000);
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		expect(await recordGraphMirror('doc_a', 'uncertain')).toBe(false);
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
		expect(await lease('doc_a')).not.toBeNull();
	});

	it('an empty read-back before the deadline does not close the obligation', async () => {
		await seed('doc_a', { graphMirror: 'writing' });
		await claimGraphWrite('doc_a', 60_000);
		await recordGraphMirror('doc_a', 'uncertain');
		await retireDocuments({ ownerId: OWNER, documentId: 'doc_a' });
		await age('doc_a', 1000);
		// The graph reads back empty now; the lost statement can still commit afterwards.
		expect(graph.held.has('doc_a')).toBe(false);
		const observed = await observeGraphCleanup('doc_a', GRAPH_WRITE_SETTLE_MS);
		expect(observed).toMatchObject({ writeLeased: true });
		expect(await closeGraphCleanup('doc_a', observed?.generation ?? -1, GRAPH_WRITE_SETTLE_MS)).toBe(false);
		expect((await row('doc_a'))?.graphMirror).toBe('pending_removal');
	});

	it('a retry never reopens a derivation whose previous write is unresolved', async () => {
		await seed('doc_r', { graphMirror: 'writing', status: 'ready' });
		await claimGraphWrite('doc_r', 60_000);
		await recordGraphMirror('doc_r', 'uncertain');
		expect(await reopenFailedGraphWrite('doc_r', GRAPH_WRITE_SETTLE_MS)).toBe(false);
		await age('doc_r', 1000);
		expect(await reopenFailedGraphWrite('doc_r', GRAPH_WRITE_SETTLE_MS)).toBe(false);
		await age('doc_r', GRAPH_WRITE_SETTLE_MS + 1000);
		const retries = await Promise.all([
			reopenFailedGraphWrite('doc_r', GRAPH_WRITE_SETTLE_MS),
			reopenFailedGraphWrite('doc_r', GRAPH_WRITE_SETTLE_MS),
		]);
		// Exactly one retry wins, and it starts with no stale lease.
		expect(retries.filter(Boolean)).toHaveLength(1);
		expect(await row('doc_r')).toMatchObject({ graphMirror: 'writing', graphWriteLeaseUntil: null });
	});
});

describe('the mirror state follows the document lifecycle (CHECK constraints)', () => {
	const insert = (values: Partial<typeof document.$inferInsert>) =>
		db.insert(document).values({
			id: `doc_chk_${Math.random().toString(36).slice(2, 8)}`,
			userId: OWNER,
			title: 't',
			source: 'upload',
			contentHash: 'h',
			...values,
		});

	it.each([
		['a live document awaiting removal', { graphMirror: 'pending_removal' as const }],
		['a live document marked removed', { graphMirror: 'removed' as const }],
		['a retired document still written', { graphMirror: 'written' as const, deletedAt: new Date() }],
		['a retired document still writing', { graphMirror: 'writing' as const, deletedAt: new Date() }],
		['a lease on a finished write', { graphMirror: 'written' as const, graphWriteLeaseUntil: new Date() }],
	])('rejects %s', async (_label, values) => {
		await expect(insert(values)).rejects.toThrow();
	});

	it.each([
		['legacy unknown, live', { graphMirror: null }],
		['legacy unknown, retired', { graphMirror: null, deletedAt: new Date() }],
		['a write in flight', { graphMirror: 'writing' as const, graphWriteLeaseUntil: new Date() }],
		['a failed write whose answer was lost', { graphMirror: 'failed' as const, graphWriteLeaseUntil: new Date() }],
		[
			'retired during its write',
			{ graphMirror: 'pending_removal' as const, deletedAt: new Date(), graphWriteLeaseUntil: new Date() },
		],
	])('accepts %s', async (_label, values) => {
		await expect(insert(values)).resolves.toBeDefined();
	});
});

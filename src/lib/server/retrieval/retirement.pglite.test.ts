/**
 * Document retirement against real Postgres rows (PGlite): logical retirement is atomic and
 * immediate, the graph cleanup obligation is durable and observable, a failed or partial
 * cleanup stays open and is retried, completion needs an empty read-back, a delayed ingest
 * cannot bring a retired copy back, and owners never touch each other's documents.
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
const { listGraphRetiredDocumentIds } = await import('#lib/server/db/retrieval/queries.ts');
const { recordGraphMirror } = await import('#lib/server/db/retrieval/mutations.ts');
const { retrievalRetention } = await import('#lib/server/jobs/retrieval-retention.ts');

const OWNER = 'usr_retire_owner';
const OTHER = 'usr_retire_other';

type Mirror = 'skipped' | 'written' | 'failed' | 'pending_removal' | 'removed' | null;

async function seed(
	id: string,
	opts: { owner?: string; sourceUri?: string; status?: 'processing' | 'ready'; graphMirror?: Mirror } = {},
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
		.select({ deletedAt: document.deletedAt, graphMirror: document.graphMirror })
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
		// Every graph read now excludes it.
		expect(await listGraphRetiredDocumentIds([OWNER])).toEqual(['doc_a']);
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

	it('retires every live copy of a source, including one still being ingested, except the kept one', async () => {
		await seed('doc_v1', { sourceUri: 'desk_file_f1' });
		await seed('doc_v2', { sourceUri: 'desk_file_f1', status: 'processing', graphMirror: null });
		await seed('doc_v3', { sourceUri: 'desk_file_f1' });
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
		expect(await listGraphRetiredDocumentIds([OWNER])).toEqual([]);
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
		await seed('doc_a', { graphMirror: null });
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

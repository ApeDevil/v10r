/**
 * The graph tier's seed query binds the query embedding once (#107). Against the real tier SQL
 * on PGlite: the rendered query carries one vector parameter, the seeds it returns (ids, order,
 * scores, limit) equal those of the former two-vector shape, the owner and corpus boundary hold,
 * an empty corpus yields nothing, the HNSW index stays usable, and the traversal stays capped at
 * two hops for the seeds' owner only.
 */
import type { PGlite } from '@electric-sql/pglite';
import { type SQL, sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { user } from '../../db/schema/auth/_better-auth';
import { chunk } from '../../db/schema/retrieval/chunk';
import { document } from '../../db/schema/retrieval/document';
import { embeddingModel } from '../../db/schema/retrieval/embedding-model';
import type { DocumentSource } from '../types';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const expandViaGraph = vi.fn(
	async () => [] as Array<{ pgId: string; entityName: string; entityType: string; relType: string }>,
);
vi.mock('#lib/server/graph/index.ts', () => ({ expandViaGraph, getEntitiesForChunks: vi.fn(async () => []) }));
vi.mock('../graph-views', () => ({ liveGraphDocuments: vi.fn(async () => ({})) }));

const { graphSeedQuery, searchGraph } = await import('./graph');
const { sourceScope } = await import('./source-scope');
const { db } = await import('#lib/server/db/index.ts');

const OWNER = makeUser({ id: 'gowner' });
const OTHER = makeUser({ id: 'gother' });
const EMPTY = makeUser({ id: 'gempty' });
const DIMENSIONS = 1536;

/** A fixed pseudo-random unit vector: full-precision floats, as an embedding model returns them. */
function fixtureVector(seedValue: number): number[] {
	let s = seedValue >>> 0;
	const next = () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5;
	};
	const v = Array.from({ length: DIMENSIONS }, next);
	const norm = Math.hypot(...v);
	return v.map((x) => x / norm);
}

/** A direction between the query and a fixture vector, so distances are distinct and ordered. */
function blend(a: number[], b: number[], weight: number): number[] {
	return a.map((x, i) => x * (1 - weight) + (b[i] ?? 0) * weight);
}

const QUERY = fixtureVector(1);

/** The seed query as it stood before #107: the vector bound in the select list and again in ORDER BY. */
function legacySeedQuery(queryEmbedding: number[], seedCount: number, userId: string, source?: DocumentSource): SQL {
	const embeddingStr = `[${queryEmbedding.join(',')}]`;
	return sql`
		SELECT
			c.id AS "chunkId",
			c.embedding <=> ${embeddingStr}::vector AS distance
		FROM retrieval.chunk c
		WHERE c.user_id = ${userId}
		  AND c.embedding IS NOT NULL
		  ${sourceScope(userId, source)}
		ORDER BY c.embedding <=> ${embeddingStr}::vector
		LIMIT ${seedCount}
	`;
}

const dialect = new PgDialect();
const paramBytes = (params: unknown[]) => params.reduce<number>((n, p) => n + Buffer.byteLength(String(p)), 0);

async function rows(query: SQL) {
	const r = await db.execute<{ chunkId: string; distance: number }>(query);
	return r.rows.map((row) => ({ chunkId: row.chunkId, distance: Number(row.distance) }));
}

async function seedDocument(id: string, userId: string, source: 'desk' | 'upload', weights: number[]) {
	await db.insert(document).values({
		id: `gdoc_${id}`,
		userId,
		title: `Graph doc ${id}`,
		source,
		sourceUri: source === 'desk' ? `desk_file_${id}` : null,
		contentHash: `gh_${id}`,
		status: 'ready',
	});
	for (const [i, weight] of weights.entries()) {
		await db.insert(chunk).values({
			id: `gchk_${id}_${i}`,
			documentId: `gdoc_${id}`,
			userId,
			level: 'paragraph',
			position: i,
			content: `graph ${id} ${i}`,
			tokenCount: 3,
			contentHash: `gc_${id}_${i}`,
			embeddingModelId: 'gemb',
			embedding: blend(QUERY, fixtureVector(100 + id.length * 10 + i), weight),
		});
	}
}

describe('graph tier seed query (#107)', () => {
	beforeAll(async () => {
		await db.insert(user).values([OWNER, OTHER, EMPTY]);
		await db
			.insert(embeddingModel)
			.values({ id: 'gemb', provider: 'google', modelName: 'text-embedding-004', dimensions: DIMENSIONS });
		await seedDocument('desk', OWNER.id, 'desk', [0.1, 0.5, 0.9]);
		await seedDocument('upload', OWNER.id, 'upload', [0.05, 0.3, 0.7]);
		// The nearest chunks of all belong to another tenant: they must never seed the owner's traversal.
		await seedDocument('foreign', OTHER.id, 'desk', [0.01, 0.02]);
	});
	afterAll(async () => {
		await testClient?.close();
	});

	it('binds the query vector once and saves exactly its serialized bytes per seed statement', () => {
		const vectorText = `[${QUERY.join(',')}]`;
		const now = dialect.sqlToQuery(graphSeedQuery(QUERY, 3, OWNER.id, undefined));
		const before = dialect.sqlToQuery(legacySeedQuery(QUERY, 3, OWNER.id));

		expect(now.params.filter((p) => p === vectorText)).toHaveLength(1);
		expect(before.params.filter((p) => p === vectorText)).toHaveLength(2);
		expect(now.sql.match(/<=>/g)).toHaveLength(1);
		expect(now.sql).toMatch(/ORDER BY distance\s+LIMIT/);
		expect(paramBytes(before.params) - paramBytes(now.params)).toBe(Buffer.byteLength(vectorText));
		// The scoped lane (desk) carries the same single vector beside its corpus predicate.
		const scoped = dialect.sqlToQuery(graphSeedQuery(QUERY, 3, OWNER.id, 'desk'));
		expect(scoped.params.filter((p) => p === vectorText)).toHaveLength(1);
	});

	it('returns the same seeds, order and distances as the two-vector shape, for every lane and limit', async () => {
		for (const source of [undefined, 'desk', 'upload'] as const) {
			for (const limit of [1, 3, 10]) {
				const now = await rows(graphSeedQuery(QUERY, limit, OWNER.id, source));
				const before = await rows(legacySeedQuery(QUERY, limit, OWNER.id, source));
				expect(now).toEqual(before);
				expect(now.length).toBe(Math.min(limit, source ? 3 : 6));
				const distances = now.map((r) => r.distance);
				expect(distances).toEqual([...distances].sort((a, b) => a - b));
			}
		}
	});

	it('never seeds from another tenant, and an empty corpus yields no results', async () => {
		const seeds = await rows(graphSeedQuery(QUERY, 10, OWNER.id, undefined));
		expect(seeds.every((s) => s.chunkId.startsWith('gchk_desk_') || s.chunkId.startsWith('gchk_upload_'))).toBe(true);
		expect(await rows(graphSeedQuery(QUERY, 3, EMPTY.id, undefined))).toEqual([]);
		expect(await searchGraph(QUERY, 10, 2, EMPTY.id)).toEqual([]);
	});

	it('keeps the HNSW-compatible shape: the same plan as the two-vector form, and alias order walks the index', async () => {
		const vectorText = `[${QUERY.join(',')}]`;
		const plan = async (text: string, params: unknown[]) => {
			const r = await testClient.query<{ 'QUERY PLAN': string }>(`EXPLAIN (COSTS OFF) ${text}`, params);
			return r.rows.map((row) => row['QUERY PLAN']).join('\n');
		};
		const planOf = (query: SQL) => {
			const { sql: text, params } = dialect.sqlToQuery(query);
			return plan(text, params);
		};
		await testClient.exec('SET enable_seqscan = off');
		try {
			// Postgres resolves `ORDER BY distance` to the select-list expression itself: identical plans.
			for (const source of [undefined, 'desk'] as const) {
				expect(await planOf(graphSeedQuery(QUERY, 3, OWNER.id, source))).toBe(
					await planOf(legacySeedQuery(QUERY, 3, OWNER.id, source)),
				);
			}
			// On this tiny fixture the planner prefers the user_id index; without that filter the
			// alias-ordered shape is served by the HNSW index, so the ordering itself is index-usable.
			const aliasOrdered = await plan(
				'SELECT c.id, c.embedding <=> $1::vector AS distance FROM retrieval.chunk c ORDER BY distance LIMIT 3',
				[vectorText],
			);
			expect(aliasOrdered).toContain('chunk_embedding_hnsw_idx');
		} finally {
			await testClient.exec('RESET enable_seqscan');
		}
	});

	it('ranks seeds by score within the limit and traverses at most two hops for the owner only', async () => {
		expandViaGraph.mockClear();
		const results = await searchGraph(QUERY, 2, 5, OWNER.id, 'desk');
		expect(results.map((r) => r.chunkId)).toEqual(['gchk_desk_0', 'gchk_desk_1']);
		expect(results.every((r) => r.tier === 3 && r.source === 'vector')).toBe(true);
		expect(results[0]?.score).toBeGreaterThan(results[1]?.score ?? 1);
		expect(expandViaGraph).toHaveBeenCalledWith(
			['gchk_desk_0', 'gchk_desk_1', 'gchk_desk_2'],
			[OWNER.id],
			{},
			2,
			expect.any(Number),
		);
	});
});

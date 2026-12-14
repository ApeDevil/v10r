/**
 * Tier 1 ranks first and materializes late (#234): the one-statement shape returns exactly
 * what the two-statement shape it replaced returned — same chunks, order, fused scores,
 * provenance and place — while only the fused `limit` rows carry content out of the
 * database. Set RETRIEVAL_LATE_MATERIALIZATION_OUT to a path to write the measured units.
 */
import { writeFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeUser } from '#lib/server/test/fixtures.ts';
import type { ChunkLevel } from '#lib/types/turn-trace.ts';
import { user } from '../../db/schema/auth/_better-auth';
import { chunk } from '../../db/schema/retrieval/chunk';
import { document } from '../../db/schema/retrieval/document';
import { embeddingModel } from '../../db/schema/retrieval/embedding-model';
import type { DocumentSource, RankedChunk } from '../types';

const statements = vi.hoisted(() => ({ log: [] as Array<{ query: string; params: unknown[] }> }));

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb({
		logger: {
			logQuery(query, params) {
				statements.log.push({ query, params });
			},
		},
	});
	return { db, client };
});

const { db, client } = (await import('#lib/server/db/index.ts')) as unknown as {
	db: typeof import('#lib/server/db/index.ts').db;
	client: PGlite;
};
const { searchContextual } = await import('./contextual');
const { sourceScope } = await import('./source-scope');
const { reciprocalRankFusion } = await import('../rank');
const { OVERFETCH_MULTIPLIER } = await import('../config');

const OWNER = makeUser({ id: 'owner-late-materialization' });
const STRANGER = makeUser({ id: 'stranger-late-materialization' });
const DIMENSIONS = 1536;
const CHUNKS_PER_OWNER = 240;
const CONTENT_CHARS = 1_200;
const DOCS_LANE_POOL = 12;
const PROMPT_CHUNKS = 4;
const TIMED_RUNS = 20;
const FILLER = ['heat', 'pump', 'water', 'loop', 'valve', 'sensor', 'cycle', 'frame', 'panel', 'route'];

function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 2 ** 32;
	};
}

function unitVector(random: () => number): number[] {
	const v = Array.from({ length: DIMENSIONS }, () => random() - 0.5);
	const norm = Math.hypot(...v);
	return v.map((x) => x / norm);
}

function contentFor(index: number, random: () => number): string {
	const budgetMentions = index % 3 === 0 ? index / 3 + 1 : 0;
	const words = Array.from({ length: budgetMentions }, () => 'budget total');
	while (words.join(' ').length < CONTENT_CHARS) words.push(FILLER[Math.floor(random() * FILLER.length)]);
	return words.join(' ').slice(0, CONTENT_CHARS);
}

async function seedOwner(owner: string, seed: number) {
	const random = seededRandom(seed);
	const sources: DocumentSource[] = ['upload', 'desk', 'web'];
	for (let d = 0; d < sources.length; d++) {
		await db.insert(document).values({
			id: `doc_${owner}_${d}`,
			userId: owner,
			title: `Document ${d} of ${owner}`,
			source: sources[d],
			sourceUri: `uri_${owner}_${d}`,
			contentHash: `h_${owner}_${d}`,
			status: 'ready',
		});
	}
	const rows = Array.from({ length: CHUNKS_PER_OWNER }, (_, i) => ({
		id: `chk_${owner}_${String(i).padStart(3, '0')}`,
		documentId: `doc_${owner}_${i % sources.length}`,
		userId: owner,
		level: (i % 2 === 0 ? 'paragraph' : 'section') as ChunkLevel,
		position: i,
		contextPrefix: i % 4 === 0 ? `Section ${i}` : null,
		content: contentFor(i, random),
		tokenCount: 300,
		contentHash: `ch_${owner}_${i}`,
		embeddingModelId: 'emb',
		embedding: unitVector(random),
	}));
	for (let i = 0; i < rows.length; i += 40) await db.insert(chunk).values(rows.slice(i, i + 40));
}

interface ListRow {
	chunkId: string;
	documentId: string;
	documentTitle: string;
	content: string;
	parentId: string | null;
	level: ChunkLevel;
	position: number;
	contentHash: string;
	sourceUri: string | null;
	resourceKey: string | null;
	distance?: number;
	rank?: number;
	[key: string]: unknown;
}

const listColumns = sql`
	r.chunk_id AS "chunkId",
	r.document_id AS "documentId",
	d.title AS "documentTitle",
	COALESCE(r.context_prefix || E'\n' || r.content, r.content) AS content,
	r.parent_id AS "parentId",
	r.level AS level,
	r.position AS position,
	r.content_hash AS "contentHash",
	d.source_uri AS "sourceUri",
	d.resource_key AS "resourceKey"`;

function rankedChunkOf(row: ListRow, score: number, source: 'vector' | 'bm25'): RankedChunk {
	return {
		chunkId: row.chunkId,
		documentId: row.documentId,
		documentTitle: row.documentTitle,
		content: row.content,
		score,
		source,
		tier: 1,
		parentId: row.parentId,
		level: row.level,
		position: Number(row.position),
		contentHash: row.contentHash,
		sourceUri: row.sourceUri,
		resourceKey: row.resourceKey,
	};
}

async function searchContextualTwoStatements(
	query: string,
	queryEmbedding: number[],
	limit: number,
	userId: string,
	source?: DocumentSource,
): Promise<RankedChunk[]> {
	const overfetch = limit * OVERFETCH_MULTIPLIER;
	const embeddingStr = `[${queryEmbedding.join(',')}]`;
	const [vectorResult, textResult] = await Promise.all([
		db.execute<ListRow>(sql`
			WITH ranked AS (
				SELECT c.id AS chunk_id, c.document_id, c.context_prefix, c.content, c.parent_id, c.level,
					c.position, c.content_hash, c.embedding <=> ${embeddingStr}::vector AS distance
				FROM retrieval.chunk c
				WHERE c.user_id = ${userId} AND c.embedding IS NOT NULL ${sourceScope(userId, source)}
				ORDER BY distance
				LIMIT ${overfetch}
			)
			SELECT ${listColumns}, r.distance AS distance
			FROM ranked r JOIN retrieval.document d ON d.id = r.document_id
			ORDER BY r.distance
		`),
		db.execute<ListRow>(sql`
			WITH ranked AS (
				SELECT c.id AS chunk_id, c.document_id, c.context_prefix, c.content, c.parent_id, c.level,
					c.position, c.content_hash, ts_rank_cd(c.search_vector, plainto_tsquery('english', ${query})) AS rank
				FROM retrieval.chunk c
				WHERE c.user_id = ${userId} AND c.search_vector @@ plainto_tsquery('english', ${query}) ${sourceScope(userId, source)}
				ORDER BY rank DESC
				LIMIT ${overfetch}
			)
			SELECT ${listColumns}, r.rank AS rank
			FROM ranked r JOIN retrieval.document d ON d.id = r.document_id
			ORDER BY r.rank DESC
		`),
	]);
	const vectorHits = vectorResult.rows.map((row) => rankedChunkOf(row, 1 - Number(row.distance), 'vector'));
	const textHits = textResult.rows.map((row) => rankedChunkOf(row, Number(row.rank), 'bm25'));
	return reciprocalRankFusion([vectorHits, textHits], (c) => c.chunkId).slice(0, limit);
}

interface Census {
	statements: number;
	rows: number;
	contentRows: number;
	bytes: number;
}

async function census(run: () => Promise<RankedChunk[]>): Promise<Census> {
	const rowsBefore: Census = { statements: 0, rows: 0, contentRows: 0, bytes: 0 };
	const original = db.execute.bind(db);
	const spy = vi.spyOn(db, 'execute').mockImplementation(async (query) => {
		const result = await original(query as never);
		rowsBefore.statements += 1;
		rowsBefore.rows += result.rows.length;
		rowsBefore.contentRows += result.rows.filter((r) => typeof r.content === 'string').length;
		rowsBefore.bytes += Buffer.byteLength(JSON.stringify(result.rows));
		return result;
	});
	try {
		await run();
	} finally {
		spy.mockRestore();
	}
	return rowsBefore;
}

async function timed(run: () => Promise<unknown>): Promise<number> {
	await run();
	const start = performance.now();
	for (let i = 0; i < TIMED_RUNS; i++) await run();
	return (performance.now() - start) / TIMED_RUNS;
}

interface PlanNode {
	'Node Type': string;
	'Index Name'?: string;
	'Relation Name'?: string;
	'Actual Rows'?: number;
	Plans?: PlanNode[];
}

function accessPaths(node: PlanNode, into: string[] = []): string[] {
	if (node['Relation Name'] === 'chunk' || node['Index Name']?.startsWith('chunk')) {
		into.push(`${node['Node Type']}${node['Index Name'] ? ` ${node['Index Name']}` : ''}`);
	}
	for (const child of node.Plans ?? []) accessPaths(child, into);
	return into;
}

async function planOf(run: () => Promise<unknown>): Promise<{ paths: string[]; ms: number }[]> {
	statements.log.length = 0;
	await run();
	const plans = [];
	for (const { query, params } of statements.log) {
		const result = await client.query<{ 'QUERY PLAN': [{ Plan: PlanNode; 'Execution Time': number }] }>(
			`EXPLAIN (ANALYZE, FORMAT JSON) ${query}`,
			params,
		);
		const [{ Plan, 'Execution Time': ms }] = result.rows[0]['QUERY PLAN'];
		plans.push({ paths: accessPaths(Plan).sort(), ms });
	}
	return plans;
}

const QUERIES = ['budget total', 'budget', 'heat pump budget', 'no such words here'];
const LIMITS = [1, PROMPT_CHUNKS, 5, DOCS_LANE_POOL, 40];
const SOURCES: (DocumentSource | undefined)[] = [undefined, 'desk'];

describe('tier 1 late materialization', () => {
	const embeddings = Array.from({ length: 3 }, (_, i) => unitVector(seededRandom(9_000 + i)));

	beforeAll(async () => {
		await db.insert(user).values([OWNER, STRANGER]);
		await db
			.insert(embeddingModel)
			.values({ id: 'emb', provider: 'google', modelName: 'text-embedding-004', dimensions: DIMENSIONS });
		await seedOwner(OWNER.id, 1);
		await seedOwner(STRANGER.id, 2);
		await client.exec('ANALYZE retrieval.chunk; ANALYZE retrieval.document;');
	}, 120_000);
	afterAll(async () => {
		await client?.close();
	});

	it('the fixture has no ties in either list, so the old order is deterministic', async () => {
		const ranks = await client.query<{ rank: number }>(
			`SELECT ts_rank_cd(search_vector, plainto_tsquery('english', 'budget total')) AS rank
			 FROM retrieval.chunk WHERE user_id = $1 AND search_vector @@ plainto_tsquery('english', 'budget total')`,
			[OWNER.id],
		);
		const values = ranks.rows.map((r) => r.rank);
		expect(values.length).toBeGreaterThan(DOCS_LANE_POOL * OVERFETCH_MULTIPLIER);
		expect(new Set(values).size).toBe(values.length);
	});

	it.each(
		QUERIES.flatMap((query) =>
			LIMITS.flatMap((limit) => SOURCES.flatMap((source) => embeddings.map((_, e) => ({ query, limit, source, e })))),
		),
	)('returns what the two-statement shape returned: "$query", limit $limit, source $source, vector $e', async ({
		query,
		limit,
		source,
		e,
	}) => {
		const before = await searchContextualTwoStatements(query, embeddings[e], limit, OWNER.id, source);
		const after = await searchContextual(query, embeddings[e], limit, OWNER.id, source);
		expect(after).toEqual(before);
		expect(after.length).toBe(Math.min(limit, before.length));
	});

	it('mixes both provenances in one result, as fusion did', async () => {
		const hits = await searchContextual('budget total', embeddings[0], DOCS_LANE_POOL, OWNER.id);
		expect(new Set(hits.map((h) => h.source))).toEqual(new Set(['vector', 'bm25']));
	});

	it('never returns another owner’s chunk', async () => {
		for (const query of QUERIES) {
			const hits = await searchContextual(query, embeddings[1], 40, OWNER.id);
			expect(hits.every((h) => h.chunkId.startsWith(`chk_${OWNER.id}_`))).toBe(true);
		}
	});

	it('moves only the fused pool out of the database, in one statement', async () => {
		const before = await census(() =>
			searchContextualTwoStatements('budget total', embeddings[0], DOCS_LANE_POOL, OWNER.id),
		);
		const after = await census(() => searchContextual('budget total', embeddings[0], DOCS_LANE_POOL, OWNER.id));
		expect(before).toMatchObject({ statements: 2, contentRows: 2 * DOCS_LANE_POOL * OVERFETCH_MULTIPLIER });
		expect(after).toMatchObject({ statements: 1, rows: DOCS_LANE_POOL, contentRows: DOCS_LANE_POOL });
		expect(after.bytes).toBeLessThan(before.bytes / 4);
	});

	it('keeps each search on the access path the two-statement shape used', async () => {
		const run = (fn: typeof searchContextual) => () => fn('budget total', embeddings[0], DOCS_LANE_POOL, OWNER.id);
		const pathsOf = async (fn: typeof searchContextual) =>
			(await planOf(run(fn))).flatMap((p) => p.paths).filter((p) => !p.includes('pkey'));

		await client.exec('SET enable_seqscan = off; SET enable_sort = off;');
		try {
			const before = await pathsOf(searchContextualTwoStatements);
			const after = await pathsOf(searchContextual);
			expect(before).toContain('Index Scan chunk_embedding_hnsw_idx');
			expect(after).toContain('Index Scan chunk_embedding_hnsw_idx');
			expect(new Set(after)).toEqual(new Set(before));
		} finally {
			await client.exec('RESET enable_seqscan; RESET enable_sort;');
		}
	});

	it('records the measured units', async () => {
		const run = (fn: typeof searchContextual, limit: number) => () =>
			fn('budget total', embeddings[0], limit, OWNER.id);
		const units = [];
		for (const limit of [PROMPT_CHUNKS, 5, DOCS_LANE_POOL]) {
			const shapes = {} as Record<string, unknown>;
			for (const [name, fn] of [
				['twoStatements', searchContextualTwoStatements],
				['lateMaterialization', searchContextual],
			] as const) {
				const plans = await planOf(run(fn, limit));
				shapes[name] = {
					...(await census(run(fn, limit))),
					executorMs: plans.map((p) => Math.round(p.ms * 100) / 100),
					accessPaths: plans.map((p) => p.paths),
					meanElapsedMs: Math.round((await timed(run(fn, limit))) * 100) / 100,
				};
			}
			units.push({ limit, overfetchPerSearch: limit * OVERFETCH_MULTIPLIER, ...shapes });
		}
		const out = process.env.RETRIEVAL_LATE_MATERIALIZATION_OUT;
		if (out) {
			writeFileSync(
				out,
				`${JSON.stringify({ fixture: { chunksPerOwner: CHUNKS_PER_OWNER, contentChars: CONTENT_CHARS, timedRuns: TIMED_RUNS, engine: 'PGlite (in-process, no network)' }, units }, null, 2)}\n`,
			);
		}
		expect(units).toHaveLength(3);
	}, 120_000);
});

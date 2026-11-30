import { describe, expect, it } from 'vitest';
import {
	documentCounts,
	INVENTORY_SCHEMA_PROBE,
	InventoryShapeError,
	inventorySchema,
	mergeFootprints,
	ownerCounts,
	POSTGRES_INVENTORY_STATEMENTS,
	type PostgresDocument,
	planGraphReconciliation,
	postgresDocuments,
	type ReconciliationScope,
	singleCount,
} from './graph-reconciliation';

const fp = (ownerId: string, documentId: string, chunks = 1, entities = 1, relationships = 0) => ({
	ownerId,
	documentId,
	chunks,
	entities,
	relationships,
});

const doc = (id: string, ownerId: string, overrides: Partial<PostgresDocument> = {}): PostgresDocument => ({
	id,
	ownerId,
	source: 'upload',
	live: true,
	status: 'ready',
	graphMirror: 'written',
	writeLeased: false,
	totalTokens: 100,
	...overrides,
});

const SCOPE: ReconciliationScope = {
	neo4jDatabase: 'neo4j',
	neo4jHostDigest: 'h',
	postgres: 'rehearsal',
	graphCorpora: ['upload', 'web', 'text', 'api'],
	purgeLegacy: false,
	schema: 'm1',
};

const plan = (input: Partial<Parameters<typeof planGraphReconciliation>[0]>) =>
	planGraphReconciliation({
		postgres: [],
		footprints: [],
		legacy: [],
		malformed: [],
		unowned: 0,
		scope: SCOPE,
		...input,
	});

describe('planGraphReconciliation: every footprint gets one category', () => {
	it('removes what no live, eligible document of the same owner supports', async () => {
		const p = await plan({
			postgres: [
				doc('doc_live', 'u1'),
				doc('doc_retired', 'u1', { live: false, graphMirror: 'pending_removal' }),
				doc('doc_desk', 'u1', { source: 'desk', graphMirror: 'skipped' }),
			],
			footprints: [
				fp('u1', 'doc_live'),
				fp('u1', 'doc_retired', 3, 2, 1),
				fp('u1', 'doc_absent'),
				fp('u1', 'doc_desk'),
			],
		});
		expect(p.removals.map((r) => [r.documentId, r.reason])).toEqual([
			['doc_absent', 'retired_or_absent'],
			['doc_desk', 'ineligible'],
			['doc_retired', 'retired_or_absent'],
		]);
		expect(p.valid).toEqual({ documents: 1, chunks: 1, entityContributions: 1, relationshipContributions: 0 });
		expect(p.expected.documents).toBe(3);
	});

	it('reports a document present under another owner and never plans to delete it, live or retired', async () => {
		const p = await plan({
			postgres: [doc('doc_x', 'u2'), doc('doc_y', 'u2', { live: false })],
			footprints: [fp('u1', 'doc_x'), fp('u1', 'doc_y')],
		});
		expect(p.removals).toEqual([]);
		expect(p.ownerMismatches.map((m) => m.postgresOwnerId)).toEqual(['u2', 'u2']);
		expect(p.unresolved).toContain('owner_mismatches');
	});

	it('leaves the graph of an unfinished ingest alone and reports it', async () => {
		const p = await plan({
			postgres: [doc('doc_new', 'u1', { status: 'processing', graphMirror: 'writing', writeLeased: true })],
			footprints: [fp('u1', 'doc_new')],
		});
		expect(p.removals).toEqual([]);
		expect(p.inFlight.map((f) => f.documentId)).toEqual(['doc_new']);
		expect(p.unresolved).toContain('in_flight');
	});
});

describe('zero removals is not privacy reconciliation', () => {
	it('lists every unresolved category separately', async () => {
		const p = await plan({
			postgres: [
				doc('doc_live', 'u1'),
				doc('doc_legacy_only', 'u1', { graphMirror: null, totalTokens: 900 }),
				doc('doc_stalled', 'u1', { graphMirror: 'writing', status: 'ready' }),
			],
			footprints: [fp('u1', 'doc_live')],
			legacy: [{ ownerId: 'u1', entities: 3, unmentionedEntities: 1, relationships: 2 }],
			malformed: [
				{ ownerId: 'u1', entities: 1, relationships: 0, crossOwnerRelationships: 0, chunksWithoutDocument: 0 },
			],
			unowned: 4,
		});
		expect(p.removals).toEqual([]);
		expect(p.unresolved).toEqual([
			'legacy_unattributable',
			'malformed_provenance',
			'unowned_nodes',
			'stalled_writes',
			'rebuild_candidates',
			'mirror_state_unknown',
		]);
		expect(p.stalledWrites).toEqual(['doc_stalled']);
		// The re-extraction cost is reported, not run: two live graph documents have no attributable facts.
		expect(p.rebuildCandidates).toEqual({ documents: 2, totalTokens: 1000 });
	});

	it('a legacy purge, when reviewed, resolves the legacy category and counts what it removes', async () => {
		const p = await plan({
			legacy: [{ ownerId: 'u1', entities: 3, unmentionedEntities: 1, relationships: 2 }],
			scope: { ...SCOPE, purgeLegacy: true },
		});
		expect(p.unresolved).not.toContain('legacy_unattributable');
		expect(p.expected).toMatchObject({ legacyEntities: 3, legacyRelationships: 2 });
	});
});

describe('the digest binds the plan AND its scope', () => {
	it('is deterministic: the same inventories in any order give the same digest', async () => {
		const postgres = [doc('a', 'u1')];
		const one = await plan({ postgres, footprints: [fp('u1', 'b'), fp('u2', 'c')] });
		const two = await plan({ postgres, footprints: [fp('u2', 'c'), fp('u1', 'b')] });
		expect(one.digest).toBe(two.digest);
	});

	it.each([
		['a count', { footprints: [fp('u1', 'b', 2)] }],
		['the legacy purge flag', { scope: { ...SCOPE, purgeLegacy: true } }],
		['the database', { scope: { ...SCOPE, neo4jDatabase: 'other' } }],
		['the Postgres target', { scope: { ...SCOPE, postgres: 'prod' as const } }],
		['an anomaly', { unowned: 1 }],
		['the eligible corpora', { scope: { ...SCOPE, graphCorpora: ['upload'] } }],
	])('changes with %s', async (_label, change) => {
		const base = await plan({ footprints: [fp('u1', 'b')] });
		const changed = await plan({ footprints: [fp('u1', 'b')], ...change });
		expect(changed.digest).not.toBe(base.digest);
	});
});

describe('inventory shapes fail closed', () => {
	it.each([
		['not a list', null],
		['a missing owner', [{ documentId: 'd', count: 1 }]],
		['a non-integer count', [{ ownerId: 'u', documentId: 'd', count: 1.5 }]],
		['a count as text', [{ ownerId: 'u', documentId: 'd', count: '3' }]],
	])('document counts: %s', (_label, rows) => {
		expect(() => documentCounts('chunks', rows)).toThrow(InventoryShapeError);
	});

	it('owner counts need every field, single counts exactly one row, Postgres rows every column', () => {
		expect(() => ownerCounts('legacy', [{ ownerId: 'u', entities: 1 }], ['entities', 'relationships'])).toThrow(
			InventoryShapeError,
		);
		expect(() => singleCount('unowned', [])).toThrow(InventoryShapeError);
		expect(() => singleCount('unowned', [{ count: 1 }, { count: 2 }])).toThrow(InventoryShapeError);
		expect(() => postgresDocuments([{ ...doc('a', 'u'), live: 'yes' }])).toThrow(InventoryShapeError);
		expect(postgresDocuments([doc('a', 'u')])).toHaveLength(1);
		expect(singleCount('unowned', [{ count: 0 }])).toBe(0);
	});
});

describe('mergeFootprints', () => {
	it('joins the three inventories per (owner, document) and keeps owners apart', () => {
		const merged = mergeFootprints(
			[{ ownerId: 'u1', documentId: 'd', count: 2 }],
			[
				{ ownerId: 'u1', documentId: 'd', count: 4 },
				{ ownerId: 'u2', documentId: 'd', count: 1 },
			],
			[{ ownerId: 'u1', documentId: 'd', count: 3 }],
		);
		expect(merged).toEqual([fp('u1', 'd', 2, 4, 3), fp('u2', 'd', 0, 1, 0)]);
	});
});

describe('schema-aware inventory (production preflight before M1)', () => {
	it('names the schema from the Stage 8A column count, and stops on a partial M1', () => {
		expect(inventorySchema(3)).toBe('m1');
		expect(inventorySchema(0)).toBe('pre-m1');
		expect(() => inventorySchema(1)).toThrow(InventoryShapeError);
		expect(INVENTORY_SCHEMA_PROBE).toMatch(/information_schema\.columns/);
	});

	it('the pre-M1 read names no Stage 8A column, and neither read selects content', () => {
		expect(POSTGRES_INVENTORY_STATEMENTS['pre-m1']).not.toMatch(
			/graph_mirror|graph_write_lease_until|graph_generation/,
		);
		for (const statement of Object.values(POSTGRES_INVENTORY_STATEMENTS)) {
			expect(statement).not.toMatch(/\b(title|content|content_hash|source_uri|metadata|embedding)\b/);
		}
	});

	it('accepts unknown write state from a pre-M1 read and reports it as unknown, never clean', async () => {
		const rows = postgresDocuments([
			{
				id: 'd1',
				ownerId: 'u1',
				source: 'upload',
				live: true,
				status: 'ready',
				graphMirror: null,
				writeLeased: null,
				totalTokens: 5,
			},
		]);
		const p = await plan({ postgres: rows, footprints: [fp('u1', 'd1')], scope: { ...SCOPE, schema: 'pre-m1' } });
		expect(p.unresolved).toEqual(expect.arrayContaining(['mirror_state_unknown', 'write_state_unknown']));
		expect(p.stalledWrites).toEqual([]);
		expect(p.unknownMirrorState).toEqual({ live: 1, retired: 0 });
	});

	it('after M1, a legacy row (NULL mirror) is still unknown, never clean', async () => {
		const p = await plan({ postgres: [doc('d1', 'u1', { graphMirror: null }), doc('d2', 'u1')] });
		expect(p.unresolved).toContain('mirror_state_unknown');
		expect(p.unknownMirrorState).toEqual({ live: 1, retired: 0 });
		const clean = await plan({ postgres: [doc('d2', 'u1')] });
		expect(clean.unresolved).not.toContain('mirror_state_unknown');
	});

	it('binds the plan digest to the schema it read', async () => {
		const a = await plan({ scope: SCOPE });
		const b = await plan({ scope: { ...SCOPE, schema: 'pre-m1' } });
		expect(a.digest).not.toBe(b.digest);
	});
});

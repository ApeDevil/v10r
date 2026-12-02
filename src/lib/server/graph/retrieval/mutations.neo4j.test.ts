/**
 * Real-Cypher rehearsal of document retirement in the retrieval graph. Runs only in the
 * `neo4j` lane (`bun run test:neo4j`) against a DISPOSABLE local Neo4j server that speaks the HTTP
 * Query API; it refuses any non-local `NEO4J_URI`, so it can never reach a real instance.
 *
 * It verifies what the mocks elsewhere cannot: that the statements in `mutations.ts` and
 * `queries.ts` do what they claim on a real graph — per-document provenance for entities AND
 * relationships, relationship identity by type, removal of exactly one document's
 * contributions, attributes re-derived from survivors, authorization by the live documents
 * (before cleanup, after cleanup, and after a delayed write), fail-closed legacy facts, guarded
 * traversal, idempotency and owner isolation.
 *
 * The engine and the Query API are real (a local Neo4j 2026.x Community server, which also
 * honours the `maxExecutionTime` every statement carries); the endpoint is not Aura's.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The test setup clears every NEO4J_* variable, so the lane takes its own and accepts only a
// loopback address: a configured production NEO4J_URI can never be picked up here.
const uri = process.env.V10R_NEO4J_REHEARSAL_URI ?? '';
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(uri)) {
	throw new Error(
		'The neo4j lane runs only against a disposable local Neo4j (V10R_NEO4J_REHEARSAL_URI=http://127.0.0.1:7474).',
	);
}
process.env.NEO4J_URI = uri;
process.env.NEO4J_USERNAME = 'neo4j';
process.env.NEO4J_PASSWORD = 'rehearsal';

const { cypher } = await import('../index');
const graphWrites = await import('./mutations');
const { deleteDocumentGraph, deleteUserGraph, documentGraphRemains } = graphWrites;
// Every write here runs inside one open authorization window; the window itself is unit-tested.
const OPEN = graphWrites.graphWriteWindow(performance.now(), 3_600_000);
const batchCreateChunks = (chunks: Parameters<typeof graphWrites.batchCreateChunks>[0]) =>
	graphWrites.batchCreateChunks(chunks, OPEN);
const storeDocumentGraph = (...args: DropLast<Parameters<typeof graphWrites.storeDocumentGraph>>) =>
	graphWrites.storeDocumentGraph(...args, OPEN);
type DropLast<T extends unknown[]> = T extends [...infer Head, unknown] ? Head : never;
const {
	expandViaGraph,
	findShortestPath,
	getAllRetrievalEntities,
	getEntitiesForChunks,
	getEntityNeighborhood,
	getRetrievalGraphStats,
} = await import('./queries');

const OWNER = 'rehearsal-owner';
const OTHER = 'rehearsal-other';
const A = 'doc_rehearsalA';
const B = 'doc_rehearsalB';

/** What Postgres would authorize: these documents live, each under OWNER unless mapped. */
const live = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, OWNER]));
const BOTH = live(A, B);
const ONLY_B = live(B);

/** Document A says Atlas is a codename and mentions Secret; B describes Atlas as a product. */
async function ingestTwoDocuments() {
	await batchCreateChunks([
		{ pgId: 'cA1', documentId: A, level: 'paragraph', ownerId: OWNER },
		{ pgId: 'cB1', documentId: B, level: 'paragraph', ownerId: OWNER },
		{ pgId: 'cB2', documentId: B, level: 'paragraph', ownerId: OWNER },
	]);
	await storeDocumentGraph(
		B,
		[
			{ name: 'Atlas', type: 'product', description: 'Atlas is the public product.' },
			{ name: 'Beta', type: 'team', description: 'Beta builds Atlas.' },
		],
		[{ sourceName: 'Beta', targetName: 'Atlas', type: 'builds', weight: 0.5 }],
		[
			{ chunkPgId: 'cB1', entityName: 'Atlas', confidence: 0.8 },
			{ chunkPgId: 'cB2', entityName: 'Beta', confidence: 0.8 },
		],
		OWNER,
	);
	await storeDocumentGraph(
		A,
		[
			{ name: 'Atlas', type: 'codename', description: 'Atlas is the codename of the private merger.' },
			{ name: 'Secret', type: 'person', description: 'Secret negotiates the merger.' },
			{ name: 'Beta', type: 'team', description: 'Beta knows about the merger.' },
		],
		[
			{ sourceName: 'Atlas', targetName: 'Secret', type: 'involves', weight: 0.9 },
			{ sourceName: 'Beta', targetName: 'Atlas', type: 'builds', weight: 0.7 },
		],
		[
			{ chunkPgId: 'cA1', entityName: 'Atlas', confidence: 0.8 },
			{ chunkPgId: 'cA1', entityName: 'Secret', confidence: 0.8 },
		],
		OWNER,
	);
}

async function entity(name: string, owner = OWNER) {
	const [row] = await cypher<{ type: string; description: string; ids: string[] }>(
		`MATCH (n:Entity {name: $name, ownerId: $owner})
		 RETURN n.type AS type, n.description AS description, n.sourceDocumentIds AS ids`,
		{ name, owner },
	);
	return row;
}

async function edge(from: string, to: string, type = 'builds') {
	const rows = await cypher<{ ids: string[]; weights: number[]; weight: number }>(
		`MATCH (:Entity {name: $from, ownerId: $owner})-[r:RELATED_TO {type: $type}]->(:Entity {name: $to, ownerId: $owner})
		 RETURN r.sourceDocumentIds AS ids, r.sourceWeights AS weights, r.weight AS weight`,
		{ from, to, type, owner: OWNER },
	);
	expect(rows.length).toBeLessThanOrEqual(1);
	return rows[0];
}

const idOf = async (name: string) =>
	(
		await cypher<{ id: string }>('MATCH (n:Entity {name: $name, ownerId: $o}) RETURN elementId(n) AS id', {
			name,
			o: OWNER,
		})
	)[0]?.id ?? '';

beforeAll(async () => {
	await cypher('MATCH (n) WHERE n.ownerId IN $owners DETACH DELETE n', { owners: [OWNER, OTHER] });
});
beforeEach(async () => {
	await cypher('MATCH (n) WHERE n.ownerId IN $owners DETACH DELETE n', { owners: [OWNER, OTHER] });
	await ingestTwoDocuments();
});
afterAll(async () => {
	await cypher('MATCH (n) WHERE n.ownerId IN $owners DETACH DELETE n', { owners: [OWNER, OTHER] });
});

describe('provenance on write', () => {
	it('records one contribution per document; the latest one is shown', async () => {
		const atlas = await entity('Atlas');
		expect(atlas?.ids).toEqual([B, A]);
		expect(atlas?.description).toBe('Atlas is the codename of the private merger.');
		expect((await edge('Beta', 'Atlas'))?.ids).toEqual([B, A]);
		expect((await edge('Atlas', 'Secret', 'involves'))?.ids).toEqual([A]);
	});

	it('a re-ingest of the same document replaces its contribution instead of adding one', async () => {
		await storeDocumentGraph(A, [{ name: 'Atlas', type: 'codename', description: 'Revised.' }], [], [], OWNER);
		const atlas = await entity('Atlas');
		expect(atlas?.ids).toEqual([B, A]);
		expect(atlas?.description).toBe('Revised.');
	});
});

describe('retired but not yet cleaned: reads already exclude it', () => {
	// Control: with both live, the same reads do see A's facts (the exclusions below are not vacuous).
	it('control: with both documents live, A’s facts are visible', async () => {
		expect(JSON.stringify(await getAllRetrievalEntities([OWNER], BOTH))).toContain('merger');
		const reached = await expandViaGraph(['cB2'], [OWNER], BOTH, 2);
		expect(reached.map((r) => r.entityName)).toContain('Secret');
		const shown = await getEntitiesForChunks(['cB1'], [OWNER], BOTH);
		expect(shown.find((e) => e.name === 'Atlas')?.description).toBe('Atlas is the codename of the private merger.');
	});

	it('shows a shared entity as the surviving document describes it and hides what only A said', async () => {
		const shown = await getEntitiesForChunks(['cB1', 'cB2'], [OWNER], ONLY_B);
		const atlas = shown.find((e) => e.name === 'Atlas');
		expect(atlas?.description).toBe('Atlas is the public product.');
		expect(atlas?.type).toBe('product');
		expect(shown.flatMap((e) => e.related.map((r) => r.name))).not.toContain('Secret');

		const all = await getAllRetrievalEntities([OWNER], ONLY_B);
		expect(all.nodes.map((n) => n.label).sort()).toEqual(['Atlas', 'Beta']);
		expect(JSON.stringify(all)).not.toContain('merger');
	});

	it('the traversal does not walk through a fact only A supports', async () => {
		// From B's Beta chunk, Atlas is reachable through an edge B supports; Secret only through A.
		const reached = await expandViaGraph(['cB2'], [OWNER], ONLY_B, 2);
		expect(reached.map((r) => r.entityName)).not.toContain('Secret');
		const neighborhood = await getEntityNeighborhood(
			(
				await cypher<{ id: string }>('MATCH (n:Entity {name: "Atlas", ownerId: $o}) RETURN elementId(n) AS id', {
					o: OWNER,
				})
			)[0]?.id ?? '',
			[OWNER],
			ONLY_B,
		);
		expect(neighborhood.nodes.map((n) => n.label).sort()).toEqual(['Atlas', 'Beta']);
		expect(JSON.stringify(neighborhood)).not.toContain('merger');
	});
});

describe('cleanup removes exactly one document', () => {
	it('deletes its chunks, its sole facts and its support; shared facts keep the survivor’s words', async () => {
		await deleteDocumentGraph(A, OWNER);
		expect(await documentGraphRemains(A, OWNER)).toEqual({ chunks: 0, entities: 0, relationships: 0 });
		expect(await entity('Secret')).toBeUndefined();
		expect(await edge('Atlas', 'Secret', 'involves')).toBeUndefined();
		const atlas = await entity('Atlas');
		expect(atlas?.ids).toEqual([B]);
		expect(atlas?.description).toBe('Atlas is the public product.');
		expect(atlas?.type).toBe('product');
		expect((await entity('Beta'))?.description).toBe('Beta builds Atlas.');
		expect((await edge('Beta', 'Atlas'))?.ids).toEqual([B]);
		const all = JSON.stringify(await getAllRetrievalEntities([OWNER], BOTH));
		expect(all).not.toContain('merger');
	});

	it('is idempotent', async () => {
		await deleteDocumentGraph(A, OWNER);
		await deleteDocumentGraph(A, OWNER);
		expect(await documentGraphRemains(A, OWNER)).toEqual({ chunks: 0, entities: 0, relationships: 0 });
		expect((await entity('Atlas'))?.ids).toEqual([B]);
	});

	it('the last supporting document takes the entity with it', async () => {
		await deleteDocumentGraph(A, OWNER);
		await deleteDocumentGraph(B, OWNER);
		expect(await cypher('MATCH (n {ownerId: $o}) RETURN n', { o: OWNER })).toEqual([]);
	});

	it('never touches another owner’s graph', async () => {
		await storeDocumentGraph(A, [{ name: 'Atlas', type: 'x', description: 'theirs' }], [], [], OTHER);
		await deleteDocumentGraph(A, OWNER);
		expect((await entity('Atlas', OTHER))?.description).toBe('theirs');
		await deleteUserGraph(OWNER);
		expect((await entity('Atlas', OTHER))?.description).toBe('theirs');
		expect(await entity('Atlas')).toBeUndefined();
	});

	it('an entity from before provenance goes only when nothing mentions it', async () => {
		await cypher(
			`CREATE (:Entity {name: 'LegacyOrphan', ownerId: $o, description: 'old'}),
			        (c:Chunk {pgId: 'cL', documentId: 'doc_legacy', ownerId: $o})-[:MENTIONS]->(:Entity {name: 'LegacyMentioned', ownerId: $o})`,
			{ o: OWNER },
		);
		await deleteDocumentGraph(A, OWNER);
		expect(await entity('LegacyOrphan')).toBeUndefined();
		expect(
			await cypher('MATCH (n:Entity {name: "LegacyMentioned", ownerId: $o}) RETURN n.name AS n', { o: OWNER }),
		).toEqual([{ n: 'LegacyMentioned' }]);
	});
});

describe('relationship provenance: identity by type, attributes from surviving contributions', () => {
	beforeEach(async () => {
		// B also says Beta FUNDS Atlas: a second edge for the same pair, never the first one's type.
		await storeDocumentGraph(
			B,
			[],
			[{ sourceName: 'Beta', targetName: 'Atlas', type: 'funds', weight: 0.3 }],
			[],
			OWNER,
		);
	});

	it('two types between one pair are two edges, each with its own contributions', async () => {
		const builds = await edge('Beta', 'Atlas', 'builds');
		expect(builds?.ids).toEqual([B, A]);
		expect(builds?.weights).toEqual([0.5, 0.7]);
		expect(builds?.weight).toBe(0.7);
		expect((await edge('Beta', 'Atlas', 'funds'))?.ids).toEqual([B]);
	});

	it('before cleanup, a read shows only the live contributions’ weight', async () => {
		const both = await getAllRetrievalEntities([OWNER], BOTH);
		const onlyB = await getAllRetrievalEntities([OWNER], ONLY_B);
		expect(both.relationshipTypes).toEqual(['builds', 'funds', 'involves']);
		const builds = (data: typeof both) =>
			data.edges.filter((e) => e.properties?.type === 'builds').map((e) => e.properties?.weight);
		expect(builds(both)).toEqual([0.7]);
		expect(builds(onlyB)).toEqual([0.5]);
	});

	it('after cleanup, the stored weight is re-derived from the survivors and the reads agree', async () => {
		await deleteDocumentGraph(A, OWNER);
		const builds = await edge('Beta', 'Atlas', 'builds');
		expect(builds).toEqual({ ids: [B], weights: [0.5], weight: 0.5 });
		expect((await edge('Beta', 'Atlas', 'funds'))?.ids).toEqual([B]);
		const shown = (await getAllRetrievalEntities([OWNER], ONLY_B)).edges
			.filter((e) => e.properties?.type === 'builds')
			.map((e) => e.properties?.weight);
		expect(shown).toEqual([0.5]);
	});

	it('one document’s duplicate relationships make one contribution with the largest weight', async () => {
		await storeDocumentGraph(
			'doc_dup',
			[],
			[
				{ sourceName: 'Beta', targetName: 'Atlas', type: 'builds', weight: 0.2 },
				{ sourceName: 'Beta', targetName: 'Atlas', type: 'builds', weight: 0.95 },
			],
			[],
			OWNER,
		);
		const builds = await edge('Beta', 'Atlas', 'builds');
		expect(builds?.ids).toEqual([B, A, 'doc_dup']);
		expect(builds?.weights).toEqual([0.5, 0.7, 0.95]);
	});
});

describe('authorization follows Postgres, not cleanup progress', () => {
	it('a write that lands after the cleanup stays invisible (retirement is terminal)', async () => {
		await deleteDocumentGraph(A, OWNER);
		// A delayed ingest of A writes again after the read-back found nothing.
		await batchCreateChunks([{ pgId: 'cA9', documentId: A, level: 'paragraph', ownerId: OWNER }]);
		await storeDocumentGraph(
			A,
			[{ name: 'Atlas', type: 'codename', description: 'Atlas is the codename of the private merger.' }],
			[{ sourceName: 'Beta', targetName: 'Atlas', type: 'builds', weight: 0.99 }],
			[{ chunkPgId: 'cA9', entityName: 'Atlas', confidence: 0.8 }],
			OWNER,
		);
		expect((await documentGraphRemains(A, OWNER)).entities).toBeGreaterThan(0);
		const all = await getAllRetrievalEntities([OWNER], ONLY_B);
		expect(JSON.stringify(all)).not.toContain('merger');
		expect(all.edges.filter((e) => e.properties?.type === 'builds').map((e) => e.properties?.weight)).toEqual([0.5]);
		const shown = await getEntitiesForChunks(['cA9', 'cB1'], [OWNER], ONLY_B);
		expect(shown.map((e) => e.description)).toEqual(['Atlas is the public product.']);
		expect((await expandViaGraph(['cA9'], [OWNER], ONLY_B, 2)).length).toBe(0);
	});

	it('facts without recorded provenance are invisible, even when a live chunk mentions them', async () => {
		await cypher(
			`MATCH (c:Chunk {pgId: 'cB1'}), (beta:Entity {name: 'Beta', ownerId: $o})
			 CREATE (c)-[:MENTIONS]->(:Entity {name: 'LegacyPrivate', ownerId: $o, type: 'person', description: 'legacy secret'})
			 CREATE (beta)-[:RELATED_TO {type: 'knows', weight: 1.0}]->(:Entity {name: 'LegacyPeer', ownerId: $o, description: 'legacy peer'})`,
			{ o: OWNER },
		);
		const all = JSON.stringify(await getAllRetrievalEntities([OWNER], BOTH));
		expect(all).not.toContain('legacy');
		expect(all).not.toContain('LegacyPeer');
		const shown = await getEntitiesForChunks(['cB1'], [OWNER], BOTH);
		expect(shown.map((e) => e.name)).not.toContain('LegacyPrivate');
		expect((await getEntityNeighborhood(await idOf('Beta'), [OWNER], BOTH)).nodes.map((n) => n.label)).not.toContain(
			'LegacyPeer',
		);
		expect((await getEntityNeighborhood(await idOf('LegacyPrivate'), [OWNER], BOTH)).nodes).toEqual([]);
		expect(await getRetrievalGraphStats([OWNER], BOTH)).toEqual({ nodes: 3, edges: 2 });
	});

	it('a contribution from a live document of ANOTHER owner does not authorize a fact', async () => {
		const mismatched = { [A]: OTHER, [B]: OWNER };
		const all = JSON.stringify(await getAllRetrievalEntities([OWNER, OTHER], mismatched));
		expect(all).not.toContain('merger');
		expect(all).toContain('public product');
	});

	it('a document of a corpus with no graph reader is simply not live for the graph', async () => {
		// Postgres leaves a desk or docs document out of `live`; whatever an old ingest wrote stays dark.
		expect(await getAllRetrievalEntities([OWNER], {})).toEqual(await getAllRetrievalEntities([OWNER], {}));
		expect((await getAllRetrievalEntities([OWNER], {})).nodes).toEqual([]);
		expect(await getRetrievalGraphStats([OWNER], {})).toEqual({ nodes: 0, edges: 0 });
	});
});

describe('traversal never crosses an unsupported node or relationship', () => {
	beforeEach(async () => {
		// A alone contributes Mid; B relates Beta→Mid→Far, and a chunk of B mentions Far.
		await storeDocumentGraph(A, [{ name: 'Mid', type: 'x', description: 'only A knows Mid' }], [], [], OWNER);
		await batchCreateChunks([{ pgId: 'cB3', documentId: B, level: 'paragraph', ownerId: OWNER }]);
		await storeDocumentGraph(
			B,
			[{ name: 'Far', type: 'y', description: 'Far' }],
			[
				{ sourceName: 'Beta', targetName: 'Mid', type: 'next', weight: 0.5 },
				{ sourceName: 'Mid', targetName: 'Far', type: 'next', weight: 0.5 },
			],
			[{ chunkPgId: 'cB3', entityName: 'Far', confidence: 0.8 }],
			OWNER,
		);
	});

	it('control: with A live, Far is two hops from Beta', async () => {
		expect((await expandViaGraph(['cB2'], [OWNER], BOTH, 2)).map((r) => r.entityName)).toContain('Far');
		expect(await findShortestPath(await idOf('Beta'), await idOf('Far'), [OWNER], BOTH)).not.toBeNull();
	});

	it('with A retired, the walk through Mid is refused although both edges are B’s', async () => {
		expect((await expandViaGraph(['cB2'], [OWNER], ONLY_B, 2)).map((r) => r.entityName)).not.toContain('Far');
		expect(await findShortestPath(await idOf('Beta'), await idOf('Far'), [OWNER], ONLY_B)).toBeNull();
	});

	it('the shortest path returns its nodes and relationships from one path', async () => {
		const path = await findShortestPath(await idOf('Beta'), await idOf('Far'), [OWNER], BOTH);
		expect(path?.nodeIds.length).toBe(3);
		expect(path?.edgeKeys.length).toBe(2);
		expect(path?.data.nodes.map((n) => n.label)).toEqual(['Beta', 'Mid', 'Far']);
	});
});

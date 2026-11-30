/**
 * Real-Cypher rehearsal of document retirement in the retrieval graph. Runs only in the
 * `neo4j` lane (`bun run test:neo4j`) against a DISPOSABLE local Neo4j 5 that speaks the HTTP
 * Query API; it refuses any non-local `NEO4J_URI`, so it can never reach a real instance.
 *
 * It verifies what the mocks elsewhere cannot: that the statements in `mutations.ts` and
 * `queries.ts` do what they claim on a real graph — per-document provenance, removal of
 * exactly one document's contributions, rebuilt descriptions, visibility of retired
 * documents before cleanup, idempotency and owner isolation.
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
const { batchCreateChunks, deleteDocumentGraph, deleteUserGraph, documentGraphRemains, storeDocumentGraph } =
	await import('./mutations');
const { expandViaGraph, getAllRetrievalEntities, getEntitiesForChunks, getEntityNeighborhood } = await import(
	'./queries'
);

const OWNER = 'rehearsal-owner';
const OTHER = 'rehearsal-other';
const A = 'doc_rehearsalA';
const B = 'doc_rehearsalB';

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

async function edge(from: string, to: string) {
	const [row] = await cypher<{ ids: string[] }>(
		`MATCH (:Entity {name: $from, ownerId: $owner})-[r:RELATED_TO]->(:Entity {name: $to, ownerId: $owner})
		 RETURN r.sourceDocumentIds AS ids`,
		{ from, to, owner: OWNER },
	);
	return row;
}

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
		expect((await edge('Atlas', 'Secret'))?.ids).toEqual([A]);
	});

	it('a re-ingest of the same document replaces its contribution instead of adding one', async () => {
		await storeDocumentGraph(A, [{ name: 'Atlas', type: 'codename', description: 'Revised.' }], [], [], OWNER);
		const atlas = await entity('Atlas');
		expect(atlas?.ids).toEqual([B, A]);
		expect(atlas?.description).toBe('Revised.');
	});
});

describe('retired but not yet cleaned: reads already exclude it', () => {
	// Control: with nothing retired, the same reads do see A's facts (the exclusions below are not vacuous).
	it('control: with nothing retired, A’s facts are visible', async () => {
		expect(JSON.stringify(await getAllRetrievalEntities([OWNER], []))).toContain('merger');
		const reached = await expandViaGraph(['cB2'], [OWNER], [], 2);
		expect(reached.map((r) => r.entityName)).toContain('Secret');
		const shown = await getEntitiesForChunks(['cB1'], [OWNER], []);
		expect(shown.find((e) => e.name === 'Atlas')?.description).toBe('Atlas is the codename of the private merger.');
	});

	it('shows a shared entity as the surviving document describes it and hides what only A said', async () => {
		const shown = await getEntitiesForChunks(['cB1', 'cB2'], [OWNER], [A]);
		const atlas = shown.find((e) => e.name === 'Atlas');
		expect(atlas?.description).toBe('Atlas is the public product.');
		expect(atlas?.type).toBe('product');
		expect(shown.flatMap((e) => e.related.map((r) => r.name))).not.toContain('Secret');

		const all = await getAllRetrievalEntities([OWNER], [A]);
		expect(all.nodes.map((n) => n.label).sort()).toEqual(['Atlas', 'Beta']);
		expect(JSON.stringify(all)).not.toContain('merger');
	});

	it('the traversal does not walk through a fact only A supports', async () => {
		// From B's Beta chunk, Atlas is reachable through an edge B supports; Secret only through A.
		const reached = await expandViaGraph(['cB2'], [OWNER], [A], 2);
		expect(reached.map((r) => r.entityName)).not.toContain('Secret');
		const neighborhood = await getEntityNeighborhood(
			(
				await cypher<{ id: string }>('MATCH (n:Entity {name: "Atlas", ownerId: $o}) RETURN elementId(n) AS id', {
					o: OWNER,
				})
			)[0]?.id ?? '',
			[OWNER],
			[A],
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
		expect(await edge('Atlas', 'Secret')).toBeUndefined();
		const atlas = await entity('Atlas');
		expect(atlas?.ids).toEqual([B]);
		expect(atlas?.description).toBe('Atlas is the public product.');
		expect(atlas?.type).toBe('product');
		expect((await entity('Beta'))?.description).toBe('Beta builds Atlas.');
		expect((await edge('Beta', 'Atlas'))?.ids).toEqual([B]);
		const all = JSON.stringify(await getAllRetrievalEntities([OWNER], []));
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

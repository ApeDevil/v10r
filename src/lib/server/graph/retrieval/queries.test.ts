/**
 * Tenancy lock for the retrieval graph reads (the cross-user graph-leak fix).
 *
 * Every read MUST constrain by ownerId and bind the caller's $ownerIds — so a
 * future refactor that drops the scope fails here. We mock the low-level `cypher`
 * runner and assert the generated statement + params, which is the contract the
 * Neo4j layer must satisfy regardless of the data in the graph.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cypherMock = vi.fn();
vi.mock('../index', () => ({ cypher: (...args: unknown[]) => cypherMock(...args) }));

const {
	getAllRetrievalEntities,
	getEntityNeighborhood,
	findShortestPath,
	expandViaGraph,
	getEntitiesForChunks,
	getRetrievalGraphStats,
} = await import('./queries');

const OWNERS = ['user-a', 'system-docs'];
const LIVE = { doc_live01: 'user-a' };

beforeEach(() => {
	cypherMock.mockReset();
	cypherMock.mockResolvedValue([]);
});

/** Assert every cypher call was owner-scoped with the exact owner set. */
function expectAllCallsScoped(owners: string[]) {
	expect(cypherMock.mock.calls.length).toBeGreaterThan(0);
	for (const [statement, params] of cypherMock.mock.calls) {
		expect(statement).toMatch(/ownerId/);
		expect((params as { ownerIds?: unknown }).ownerIds).toEqual(owners);
		// Authorization by Postgres: every read binds the live documents and admits a fact only
		// through a contribution of a live document of the fact's own owner.
		expect((params as { live?: unknown }).live).toEqual(LIVE);
		expect(statement).toMatch(/\$live\[d\] = /);
		// Unknown provenance is not provenance: no read may admit a fact without it.
		expect(statement).not.toMatch(/sourceDocumentIds IS NULL OR/);
	}
}

describe('retrieval graph reads are tenant-scoped', () => {
	it('getAllRetrievalEntities scopes nodes and edges', async () => {
		await getAllRetrievalEntities(OWNERS, LIVE);
		expectAllCallsScoped(OWNERS);
	});

	it('getEntityNeighborhood scopes the center and neighbors', async () => {
		await getEntityNeighborhood('elem-1', OWNERS, LIVE);
		expectAllCallsScoped(OWNERS);
		for (const [, params] of cypherMock.mock.calls) {
			expect((params as { id?: string }).id).toBe('elem-1');
		}
	});

	it('findShortestPath scopes both endpoints and the path', async () => {
		await findShortestPath('a', 'b', OWNERS, LIVE);
		expectAllCallsScoped(OWNERS);
		// the path predicate must guard every node on the path
		for (const [statement] of cypherMock.mock.calls) {
			expect(statement).toMatch(/all\(node IN nodes\(p\) WHERE node\.ownerId IN \$ownerIds AND /);
		}
	});

	it('expandViaGraph scopes the traversed entities and chunks', async () => {
		await expandViaGraph(['seed-1'], OWNERS, LIVE, 2);
		expectAllCallsScoped(OWNERS);
		for (const [, params] of cypherMock.mock.calls) {
			expect((params as { seedChunkIds?: string[] }).seedChunkIds).toEqual(['seed-1']);
		}
	});

	it('getEntitiesForChunks scopes the mentioned entities', async () => {
		await getEntitiesForChunks(['chunk-1'], OWNERS, LIVE);
		expectAllCallsScoped(OWNERS);
	});

	it('getRetrievalGraphStats scopes the node and edge counts', async () => {
		await getRetrievalGraphStats(OWNERS, LIVE);
		expectAllCallsScoped(OWNERS);
	});
});

describe('the traversal and the path guard every step', () => {
	it('expandViaGraph checks the seed chunk, every node and every relationship on the path', async () => {
		await expandViaGraph(['seed-1'], OWNERS, LIVE, 2);
		const [statement] = cypherMock.mock.calls[0] as [string];
		expect(statement).toMatch(/\$live\[seed\.documentId\] = seed\.ownerId/);
		expect(statement).toMatch(/all\(n IN nodes\(p\) WHERE n\.ownerId IN \$ownerIds AND /);
		expect(statement).toMatch(/all\(r IN relationships\(p\) WHERE any\(d IN/);
		expect(statement).toMatch(/\$live\[relChunk\.documentId\] = relChunk\.ownerId/);
		// The entity type is the live contributions' type, never the stored attribute.
		expect(statement).not.toMatch(/related\.type AS entityType/);
	});

	it('findShortestPath reads one path in one statement', async () => {
		await findShortestPath('a', 'b', OWNERS, LIVE);
		expect(cypherMock).toHaveBeenCalledTimes(1);
	});
});

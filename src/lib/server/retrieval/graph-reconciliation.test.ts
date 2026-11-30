import { describe, expect, it } from 'vitest';
import { mergeFootprints, planGraphReconciliation } from './graph-reconciliation';

const fp = (ownerId: string, documentId: string, chunks = 1, entities = 1, relationships = 0) => ({
	ownerId,
	documentId,
	chunks,
	entities,
	relationships,
});

describe('planGraphReconciliation', () => {
	it('marks graph data of a document that is not live for its owner as an orphan', async () => {
		const plan = await planGraphReconciliation(
			[{ id: 'doc_live', ownerId: 'u1' }],
			[fp('u1', 'doc_live'), fp('u1', 'doc_gone', 3, 2, 1)],
			[],
		);
		expect(plan.orphans.map((o) => o.documentId)).toEqual(['doc_gone']);
		expect(plan.expected).toEqual({
			documents: 1,
			chunks: 3,
			entityContributions: 2,
			relationshipContributions: 1,
			unmentionedLegacyEntities: 0,
		});
	});

	it('reports a document live under another owner as a mismatch and never plans to delete it', async () => {
		const plan = await planGraphReconciliation([{ id: 'doc_x', ownerId: 'u2' }], [fp('u1', 'doc_x')], []);
		expect(plan.orphans).toEqual([]);
		expect(plan.ownerMismatches).toEqual([{ ...fp('u1', 'doc_x'), postgresOwnerId: 'u2' }]);
	});

	it('is deterministic: the same inventories in any order give the same digest', async () => {
		const live = [{ id: 'a', ownerId: 'u1' }];
		const one = await planGraphReconciliation(live, [fp('u1', 'b'), fp('u2', 'c')], []);
		const two = await planGraphReconciliation(live, [fp('u2', 'c'), fp('u1', 'b')], []);
		expect(one.digest).toBe(two.digest);
		const changed = await planGraphReconciliation(live, [fp('u1', 'b'), fp('u2', 'c', 2)], []);
		expect(changed.digest).not.toBe(one.digest);
	});

	it('counts the legacy entities the removal will clear, only for owners it touches', async () => {
		const plan = await planGraphReconciliation(
			[],
			[fp('u1', 'gone')],
			[
				{ ownerId: 'u1', entities: 3, unmentionedEntities: 2, relationships: 0 },
				{ ownerId: 'u2', entities: 5, unmentionedEntities: 5, relationships: 0 },
			],
		);
		expect(plan.expected.unmentionedLegacyEntities).toBe(2);
	});

	it('an empty plan is the verified end state', async () => {
		const plan = await planGraphReconciliation([{ id: 'a', ownerId: 'u1' }], [fp('u1', 'a')], []);
		expect(plan.orphans).toEqual([]);
		expect(plan.expected.documents).toBe(0);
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

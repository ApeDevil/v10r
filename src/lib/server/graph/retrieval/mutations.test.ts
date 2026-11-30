/**
 * The cleanup read-back is a verification, so an absent or malformed answer is never read as
 * "nothing left" (a zero would close a cleanup obligation on no evidence).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cypherMock = vi.fn();
vi.mock('../index', () => ({ cypher: (...args: unknown[]) => cypherMock(...args) }));

const { batchCreateChunks, documentGraphRemains, graphWriteWindow, storeDocumentGraph } = await import('./mutations');
const { TIMEOUT_MS } = await import('../config');

beforeEach(() => cypherMock.mockReset());

describe('documentGraphRemains', () => {
	it('reads three counts from exactly one row', async () => {
		cypherMock.mockResolvedValue([{ chunks: 0, entities: 2, relationships: 1 }]);
		expect(await documentGraphRemains('doc_1', 'usr_1')).toEqual({ chunks: 0, entities: 2, relationships: 1 });
	});

	it.each([
		['no rows (a write-only answer)', []],
		[
			'two rows',
			[
				{ chunks: 0, entities: 0, relationships: 0 },
				{ chunks: 0, entities: 0, relationships: 0 },
			],
		],
		['a missing field', [{ chunks: 0, entities: 0 }]],
		['a null field', [{ chunks: 0, entities: null, relationships: 0 }]],
		['a non-numeric field', [{ chunks: 'many', entities: 0, relationships: 0 }]],
		['a negative count', [{ chunks: -1, entities: 0, relationships: 0 }]],
		['a fractional count', [{ chunks: 0.5, entities: 0, relationships: 0 }]],
	])('throws on %s instead of reporting zero', async (_label, rows) => {
		cypherMock.mockResolvedValue(rows);
		await expect(documentGraphRemains('doc_1', 'usr_1')).rejects.toMatchObject({ kind: 'malformed' });
	});
});

/** R-1 (8D): no write statement leaves after its authorization window, and none outlives it. */
describe('the graph write window', () => {
	const chunkRow = { pgId: 'c1', documentId: 'doc_1', level: 'paragraph', ownerId: 'usr_1' };
	const entity = { name: 'Atlas', type: 'codename', description: 'd' };

	it('refuses to dispatch once the window has ended, as a known (answered) outcome', async () => {
		const ended = { remainingMs: () => 0 };
		await expect(batchCreateChunks([chunkRow], ended)).rejects.toMatchObject({
			kind: 'write_window_closed',
			answered: true,
		});
		expect(cypherMock).not.toHaveBeenCalled();
	});

	it('stops a multi-statement phase between statements when the window ends mid-phase', async () => {
		let left = 1000;
		cypherMock.mockImplementation(async () => {
			left = 0; // the first statement used the rest of the lease
			return [];
		});
		await expect(
			storeDocumentGraph(
				'doc_1',
				[entity],
				[{ sourceName: 'Atlas', targetName: 'Atlas', type: 'x', weight: 1 }],
				[],
				'usr_1',
				{ remainingMs: () => left },
			),
		).rejects.toMatchObject({ kind: 'write_window_closed' });
		expect(cypherMock).toHaveBeenCalledTimes(1);
	});

	it('bounds each statement’s client timeout by what is left of the window', async () => {
		cypherMock.mockResolvedValue([]);
		await batchCreateChunks([chunkRow], { remainingMs: () => 1234 });
		expect(cypherMock.mock.calls[0]?.[2]).toEqual({ timeoutMs: 1234 });
		await batchCreateChunks([chunkRow], { remainingMs: () => 10 * TIMEOUT_MS });
		expect(cypherMock.mock.calls[1]?.[2]).toEqual({ timeoutMs: TIMEOUT_MS });
	});

	it('counts from before the claim, on the monotonic clock', () => {
		const opened = performance.now() - 400;
		const left = graphWriteWindow(opened, 1000).remainingMs();
		expect(left).toBeLessThanOrEqual(600);
		expect(left).toBeGreaterThan(0);
	});
});

/**
 * The cleanup read-back is a verification, so an absent or malformed answer is never read as
 * "nothing left" (a zero would close a cleanup obligation on no evidence).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cypherMock = vi.fn();
vi.mock('../index', () => ({ cypher: (...args: unknown[]) => cypherMock(...args) }));

const { documentGraphRemains } = await import('./mutations');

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

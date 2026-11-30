/**
 * The embedding width is declared where each layer needs it — the `vector(N)` column (the
 * sink imports no domain), the policy leaf, the corpora showcase text (client code) — and this
 * test holds the three to one value (R-9).
 */
import { describe, expect, it } from 'vitest';
import { chunk } from '#lib/server/db/schema/retrieval/chunk.ts';
import { RETRIEVAL_CORPORA } from '#lib/types/retrieval-corpora.ts';
import { EMBEDDING_DIMENSIONS } from './embed-config';

describe('embedding width', () => {
	it('the column, the policy and the corpora description agree', () => {
		expect(chunk.embedding.getSQLType()).toBe(`vector(${EMBEDDING_DIMENSIONS})`);
		expect(JSON.stringify(RETRIEVAL_CORPORA)).toContain(`pgvector ${EMBEDDING_DIMENSIONS}`);
	});
});

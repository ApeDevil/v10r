/**
 * The semantic lane's index is derived, never canonical: it refuses to rank against another
 * registry or another embedding model instead of silently representing obsolete knowledge.
 */
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import { registryDigest } from './registry-digest.ts';
import { buildSemanticIndex, rankSemantic, semanticDocument } from './semantic-index.ts';

const DIGEST = registryDigest(REGISTRY);
const ids = REGISTRY.patterns.map((pattern) => pattern.id);
// A toy embedding: one dimension per record, so a record's own vector is its nearest neighbour.
const vectorOf = (id: string) => ids.map((other) => (other === id ? 1 : 0));
const index = buildSemanticIndex(REGISTRY, DIGEST, 'toy/one-hot', vectorOf);

describe('semantic index', () => {
	it('embeds what a record means: its name, capabilities, keywords and purpose', () => {
		const record = REGISTRY.patterns[0];
		expect(semanticDocument(record)).toContain(record.title);
		for (const capability of record.capabilities) expect(semanticDocument(record)).toContain(capability);
	});

	it('ranks current canonical ids by similarity', () => {
		const lookup = rankSemantic(index, REGISTRY, DIGEST, vectorOf('rate-limiting'), 'toy/one-hot', 3);
		expect(lookup.ok && lookup.hits[0]).toEqual({ id: 'rate-limiting', similarity: 1 });
	});

	it('refuses a stale registry or another model rather than ranking', () => {
		expect(rankSemantic(index, REGISTRY, 'other-digest', vectorOf('rate-limiting'), 'toy/one-hot')).toMatchObject({
			ok: false,
			reason: 'stale-registry',
		});
		expect(rankSemantic(index, REGISTRY, DIGEST, vectorOf('rate-limiting'), 'other/model')).toMatchObject({
			ok: false,
			reason: 'model-mismatch',
		});
	});

	it('drops ids the registry no longer has', () => {
		const stale = { ...index, vectors: { ...index.vectors, 'retired-record': vectorOf('rate-limiting') } };
		const lookup = rankSemantic(stale, REGISTRY, DIGEST, vectorOf('rate-limiting'), 'toy/one-hot', 5);
		expect(lookup.ok && lookup.hits.some((hit) => hit.id === 'retired-record')).toBe(false);
	});
});

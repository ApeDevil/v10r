/**
 * The semantic discovery lane (Slice 4.1): a REGENERABLE vector index over the registry, never a
 * second registry. The registry stays the only canonical authority; this module only says which
 * current records MEAN something close to a request, as discovery evidence for `planner.ts`
 * (`semantic`), never as proof that a record owns a capability.
 *
 * - The index is derived from `semanticDocument()` of every record and carries the registry digest
 *   it was built from and the embedding model that built it. A lookup against any other registry
 *   or with another model refuses instead of ranking: a stale index must not silently represent
 *   obsolete knowledge.
 * - Results resolve to current canonical ids only; an id the registry no longer has is dropped.
 * - Embedding itself is the caller's: this module is provider-free, framework-free and
 *   filesystem-free, so the offline MCP never needs a provider — without an index it simply
 *   discovers lexically.
 */
import type { PatternRecord, Registry } from './schema.ts';

export const SEMANTIC_INDEX_FORMAT = 1;

/** What a record is embedded as: its name, what it provides, its context terms and its purpose. */
export function semanticDocument(record: PatternRecord): string {
	return [record.title, record.capabilities.join('; '), record.keywords.join(', '), record.summary, record.when_to_use]
		.filter((part) => part.trim().length > 0)
		.join('. ');
}

export interface SemanticIndex {
	format: typeof SEMANTIC_INDEX_FORMAT;
	/** The embedding model (provider/model/dimensions) the vectors belong to. */
	model: string;
	/** `registryDigest()` of the registry the documents were built from. */
	registryDigest: string;
	/** Canonical id → unit-length vector of `semanticDocument(record)`. */
	vectors: Record<string, number[]>;
}

export type SemanticLookup =
	| { ok: true; hits: { id: string; similarity: number }[] }
	| { ok: false; reason: 'stale-registry' | 'model-mismatch' | 'empty-query'; detail: string };

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
const norm = (a: readonly number[]) => Math.sqrt(dot(a, a));

/**
 * Rank the current records by cosine similarity to a query vector embedded with `model`.
 * `digest` is the caller's `registryDigest(registry)` (passed in so this module stays crypto-free).
 */
export function rankSemantic(
	index: SemanticIndex,
	registry: Registry,
	digest: string,
	query: readonly number[],
	model: string,
	limit = 10,
): SemanticLookup {
	if (index.registryDigest !== digest) {
		return {
			ok: false,
			reason: 'stale-registry',
			detail: `the index was built from registry ${index.registryDigest}, not ${digest}: rebuild it`,
		};
	}
	if (index.model !== model) {
		return {
			ok: false,
			reason: 'model-mismatch',
			detail: `the index holds ${index.model} vectors, the query is ${model}`,
		};
	}
	const length = norm(query);
	if (length === 0) return { ok: false, reason: 'empty-query', detail: 'the query vector is empty' };
	const current = new Set(registry.patterns.map((pattern) => pattern.id));
	const hits = Object.entries(index.vectors)
		.filter(([id]) => current.has(id))
		.map(([id, vector]) => ({ id, similarity: dot(vector, query) / (length * (norm(vector) || 1)) }))
		.sort((a, b) => b.similarity - a.similarity || (a.id < b.id ? -1 : 1))
		.slice(0, limit)
		.map((hit) => ({ id: hit.id, similarity: Math.round(hit.similarity * 1000) / 1000 }));
	return { ok: true, hits };
}

/** Build an index from vectors the caller embedded for `semanticDocument()` of every record. */
export function buildSemanticIndex(
	registry: Registry,
	digest: string,
	model: string,
	vectorOf: (id: string) => readonly number[],
): SemanticIndex {
	const vectors: Record<string, number[]> = {};
	for (const record of registry.patterns) {
		const vector = vectorOf(record.id);
		const length = norm(vector) || 1;
		vectors[record.id] = vector.map((value) => value / length);
	}
	return { format: SEMANTIC_INDEX_FORMAT, model, registryDigest: digest, vectors };
}

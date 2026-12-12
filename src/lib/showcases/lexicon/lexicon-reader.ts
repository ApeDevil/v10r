import type { Lexicon, LexiconRegistryView, LexiconTarget } from '#patterns/lexicon.ts';
import { compileLexicon, type LexicalResolution, resolveTerms } from '#patterns/lexicon-resolver.ts';
import { INFRASTRUCTURE_NEEDS } from '#patterns/schema.ts';

export type LexiconReader = (request: string, contexts: readonly string[]) => LexicalResolution;

export function lexiconReader(
	lexicon: Pick<Lexicon, 'entries' | 'ambiguities'>,
	registry: LexiconRegistryView,
): LexiconReader {
	const index = compileLexicon(lexicon, registry);
	return (request, contexts) => resolveTerms(request, index, { contexts });
}

export const conceptKey = (target: LexiconTarget) => `${target.kind}:${target.id}`;

/** A concept's display name by its key: a record's title, a need's title; a capability or technology is its own name. */
export function conceptNames(registry: LexiconRegistryView): Record<string, string> {
	return Object.fromEntries([
		...registry.patterns.map((record) => [conceptKey({ kind: 'record', id: record.id }), record.title]),
		...INFRASTRUCTURE_NEEDS.map((need) => [conceptKey({ kind: 'need', id: need.id }), need.title]),
	]);
}

import { REGISTRY, type Registry } from '#lib/server/patterns/index.ts';
import type { Lexicon, LexiconRegistryView } from '#patterns/lexicon.ts';

/**
 * The registry as the resolver reads it, and nothing more: each record's capabilities are cut to
 * those a lexicon label names, since `compileLexicon` reads no other capability.
 */
export function lexiconRegistryView(lexicon: Lexicon, registry: Registry = REGISTRY): LexiconRegistryView {
	const namedCapabilities = new Set(
		lexicon.entries
			.flatMap((entry) => [entry.target, ...entry.labels.flatMap((label) => (label.refers ? [label.refers] : []))])
			.filter((target) => target.kind === 'capability')
			.map((target) => target.id),
	);
	return {
		patterns: registry.patterns.map((record) => ({
			id: record.id,
			title: record.title,
			category: record.category,
			capabilities: record.capabilities.filter((capability) => namedCapabilities.has(capability)),
		})),
		categories: registry.categories.map((category) => ({ id: category.id })),
	};
}

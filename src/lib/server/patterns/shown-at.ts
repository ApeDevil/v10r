/**
 * Which pattern records a page demonstrates, derived from the registry's own showcase evidence
 * (`evidence[kind=showcase].path`), never from a hand map. A showcase, Studio or workflow page links
 * back to these records; a page no record cites gets nothing, and that absence is reported, not
 * filled in. A showcase reference is a demonstration, not verification: the explorer shows each
 * record's derived maturity beside it.
 */
import { maturityOf } from '#patterns/schema.ts';
import { REGISTRY, type Registry } from './registry';

export interface ShownPattern {
	id: string;
	title: string;
	kind: string;
	maturity: string;
}

/** The page a showcase reference points at: the path without its hash or query. */
export const showcasePage = (path: string): string => path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';

const indexes = new WeakMap<Registry, Map<string, ShownPattern[]>>();

function indexOf(registry: Registry): Map<string, ShownPattern[]> {
	let index = indexes.get(registry);
	if (index) return index;
	index = new Map();
	for (const pattern of registry.patterns) {
		const pages = new Set(
			pattern.evidence.filter((entry) => entry.kind === 'showcase').map((entry) => showcasePage(entry.path)),
		);
		for (const page of pages) {
			const shown = index.get(page) ?? [];
			shown.push({
				id: pattern.id,
				title: pattern.title,
				kind: pattern.kind,
				maturity: maturityOf(registry, pattern.id),
			});
			index.set(page, shown);
		}
	}
	indexes.set(registry, index);
	return index;
}

/** The records whose showcase evidence cites exactly this (de-localized) page, in registry order. */
export function patternsShownAt(pathname: string, registry: Registry = REGISTRY): ShownPattern[] {
	return indexOf(registry).get(showcasePage(pathname)) ?? [];
}

/** Every page some record cites as its showcase, for the consistency gate. */
export function showcasePages(registry: Registry = REGISTRY): string[] {
	return [...indexOf(registry).keys()].sort();
}

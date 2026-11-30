/**
 * Resource identity: the one function that names a public thing (D-47, R-5).
 *
 * - **Resource key** — the locale-bare identity of a public resource: `<surface>:<path><anchor>`,
 *   e.g. `doc:/docs/blueprint/ai/graph-rag`, `page:/workflows/pim-excel`,
 *   `section:/showcases/ui/button#variants`; a pattern record is `pattern:<id>`.
 *   Stored as `retrieval.document.resource_key` (the docs corpus), carried by retrieved chunks
 *   and cited by grounding items.
 * - **Search record id** — one locale's indexed copy of that resource:
 *   `<surface>:<locale>:<path><anchor>`. Derived from the same parts, never parsed back.
 *
 * Neither is a source location (`retrieval.document.source_uri`: where the source is read
 * from), a document id (one ingestion of a source), a chunk id (a supporting fragment) or a
 * content hash. Pure and import-free so the Bun ingest script reads it by relative path.
 */

/** The public resource kinds; a quick-search surface, or a pattern-registry record. */
export type ResourceSurface = 'page' | 'showcase' | 'section' | 'doc' | 'blog' | 'pattern';

const tail = (path: string, anchor: string | null | undefined) => `${path}${anchor ?? ''}`;

/** The locale-bare canonical key of a public resource. */
export function resourceKey(surface: ResourceSurface, path: string, anchor?: string | null): string {
	return `${surface}:${tail(path, anchor)}`;
}

/** A pattern-registry record's resource key. */
export const patternResourceKey = (id: string): string => resourceKey('pattern', id);

/** The id of one locale's search record for a resource. */
export function searchRecordId(
	surface: Exclude<ResourceSurface, 'pattern'>,
	locale: string,
	path: string,
	anchor?: string | null,
): string {
	return `${surface}:${locale}:${tail(path, anchor)}`;
}

/**
 * The site path a resource key names, or null for a key with no page of its own (a pattern
 * record is cited by its id, not a path). The anchor is dropped: citations name the page.
 */
export function resourcePath(key: string): string | null {
	const at = key.indexOf(':');
	if (at < 0) return null;
	const surface = key.slice(0, at);
	const rest = key.slice(at + 1);
	if (surface === 'pattern' || !rest.startsWith('/')) return null;
	const hash = rest.indexOf('#');
	return hash < 0 ? rest : rest.slice(0, hash);
}

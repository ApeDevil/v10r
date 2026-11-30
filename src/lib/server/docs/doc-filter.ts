/**
 * doc-filter — single source of truth for which docs are public, plus the shared
 * markdown helpers used by BOTH consumers of the docs corpus:
 *   - src/lib/server/docs/manifest.ts  (the /docs routes, via Vite import.meta.glob)
 *   - scripts/db/ingest-docs.ts        (the chatbot retrieval ingestion, under Bun)
 *
 * Kept Vite-free and dependency-light (only `yaml`) so the Bun script can import it
 * by relative path. Neither consumer may keep its own copy of these constants:
 * duplicates drift into stale blocklist entries pointing at moved files.
 */
import { parse as parseYaml } from 'yaml';
import type { DocSection } from '../../docs/types';

/**
 * Docs hidden from BOTH the /docs routes and the retrieval corpus.
 * Retrieval-only exclusions — docs that render for humans but must not be embedded —
 * are passed per-consumer via the `extra` arg to {@link isBlocked}.
 */
export const BLOCKLIST = new Set<string>(['docs/blueprint/blog.md', 'docs/stack/vendors.md']);

/** Path prefixes excluded everywhere (process notes, guides). */
export const BLOCKED_PREFIXES = ['docs/guides/', 'docs/blueprint/desk/'];

export interface ParsedFile {
	frontmatter: Record<string, unknown>;
	body: string;
}

/**
 * Is this doc excluded from a corpus? `extra` lets one consumer add its own
 * exclusions (e.g. the retrieval ingester hides planned-but-unbuilt designs that still
 * render for humans at /docs).
 */
export function isBlocked(sourcePath: string, extra?: ReadonlySet<string>): boolean {
	if (BLOCKLIST.has(sourcePath)) return true;
	if (extra?.has(sourcePath)) return true;
	if (sourcePath.endsWith('/README.md')) return true;
	return BLOCKED_PREFIXES.some((p) => sourcePath.startsWith(p));
}

/** The public docs sections, in `/docs/<section>/…` order. */
export const DOCS_SECTIONS: readonly DocSection[] = ['foundation', 'blueprint', 'stack', 'pattern-library'];

/**
 * Sections generated from another authority. They render at /docs but never enter the
 * retrieval corpus: an embedded copy cannot follow its source (R-3; the pattern pages are
 * built from `pattern-library/registry.json`, served live by the pattern tools).
 */
export const GENERATED_DOCS_SECTIONS: ReadonlySet<DocSection> = new Set(['pattern-library']);

/**
 * Where a docs file renders: its section, slug and page path. One rule for the /docs
 * manifest and the retrieval ingest, so the path a chunk cites is the page that renders it.
 * Null for a file outside the public sections.
 */
export function docsRoute(sourcePath: string): { section: DocSection; slug: string; path: string } | null {
	const parts = sourcePath.split('/');
	if (parts[0] !== 'docs') return null;
	const section = DOCS_SECTIONS.find((s) => s === parts[1]);
	if (!section) return null;
	const fileBase = parts[parts.length - 1].replace(/\.md$/, '');
	// Blueprint keeps its folder structure; every other section is flat.
	const slug = section === 'blueprint' ? parts.slice(2).join('/').replace(/\.md$/, '') : slugify(fileBase);
	return { section, slug, path: `/docs/${section}/${slug}` };
}

export function slugify(s: string): string {
	return s
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');
}

export function parseFrontmatter(raw: string): ParsedFile {
	if (!raw.startsWith('---\n')) return { frontmatter: {}, body: raw };
	const end = raw.indexOf('\n---', 4);
	if (end === -1) return { frontmatter: {}, body: raw };
	try {
		const fm = (parseYaml(raw.slice(4, end)) as Record<string, unknown> | null) ?? {};
		return { frontmatter: fm, body: raw.slice(end + 4).replace(/^\n/, '') };
	} catch {
		return { frontmatter: {}, body: raw };
	}
}

export function deriveTitle(body: string): string | null {
	for (const line of body.split('\n')) {
		const m = /^#\s+(.+)$/.exec(line.trim());
		if (m) return m[1].trim();
	}
	return null;
}

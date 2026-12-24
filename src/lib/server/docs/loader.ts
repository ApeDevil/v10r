import { DOCS_LANG } from '#lib/docs/language.ts';
import type { DocEntry, DocSection } from '#lib/docs/types.ts';
import { renderBlogPost } from '#lib/server/blog/pipeline.ts';
import type { TocEntry } from '#lib/server/blog/types.ts';
import { documentLink } from './document-links';
import { getEntry, getManifest, getRawMarkdown } from './manifest';
import { ROOT_DOCS, type RootDoc } from './markdown-urls';

export { getManifest, getEntry };

/** What the page of a document shows of its entry; the rest would travel in every page's data. */
export type DocHeading = Pick<DocEntry, 'section' | 'slug' | 'title' | 'description'>;

export interface RenderedDoc {
	entry: DocHeading;
	html: string;
	toc: TocEntry[];
	wholeReading?: string;
}

/** DocPage's header shows the title, so the document's own `# Title` line is dropped, with or without frontmatter before it. */
export function withoutTitleHeading(markdown: string): string {
	return markdown.replace(/^((?:---\n[\s\S]*?\n---\n)?\s*)#\s+.+\n+/, '$1');
}

// Rendered docs are a pure function of the source markdown, which is bundled and
// build-frozen (import.meta.glob) — the heavy Shiki+remark pipeline produces
// byte-identical, visitor-independent HTML on every request. Memoize per source
// path so warm instances skip the pipeline entirely. Bounded by the doc count.
// Skipped in dev (import.meta.env.PROD === false) so live doc edits still render.
const renderCache = new Map<string, RenderedDoc>();

/** A page that failed to render stops the build: prerendered, its error notice would be the page. */
async function renderOrFail(markdown: string, sourcePath: string) {
	const result = await renderBlogPost(markdown, {
		narration: { lang: DOCS_LANG, document: true },
		resolveLink: (href) => documentLink(href, sourcePath),
	});
	if (result.failed) throw new Error(`${sourcePath} did not render`);
	return result;
}

export async function renderDoc(section: DocSection, slug: string): Promise<RenderedDoc | null> {
	const entry = getEntry(section, slug);
	if (!entry) return null;

	const cached = import.meta.env.PROD ? renderCache.get(entry.sourcePath) : undefined;
	if (cached) return cached;

	const raw = getRawMarkdown(entry.sourcePath);
	if (raw === null) return null;

	const stripped = withoutTitleHeading(raw);
	const result = await renderOrFail(stripped, entry.sourcePath);
	const { title, description } = entry;
	const rendered: RenderedDoc = {
		entry: { section, slug, title, description },
		html: result.html,
		toc: result.toc,
		wholeReading: result.wholeReading,
	};
	if (import.meta.env.PROD) renderCache.set(entry.sourcePath, rendered);
	return rendered;
}

export interface RenderedRootDoc {
	doc: RootDoc;
	html: string;
	toc: TocEntry[];
	wholeReading?: string;
}

const rootRenderCache = new Map<string, RenderedRootDoc>();

/**
 * The two repo-root entry-point docs (ROOT_DOCS) sit outside the manifest —
 * buildEntry can't hold them — but they still deserve rendered HTML pages at
 * /docs/<slug>, or every human-facing link lands on the raw `.md` layer.
 * Same pipeline, same H1 strip, same memoization as renderDoc.
 */
export async function renderRootDoc(slug: string): Promise<RenderedRootDoc | null> {
	const doc = ROOT_DOCS.find((entry) => entry.slug === slug);
	if (!doc) return null;

	const cached = import.meta.env.PROD ? rootRenderCache.get(doc.sourcePath) : undefined;
	if (cached) return cached;

	const raw = getRawMarkdown(doc.sourcePath);
	if (raw === null) return null;

	const stripped = withoutTitleHeading(raw);
	const result = await renderOrFail(stripped, doc.sourcePath);
	const rendered: RenderedRootDoc = { doc, html: result.html, toc: result.toc, wholeReading: result.wholeReading };
	if (import.meta.env.PROD) rootRenderCache.set(doc.sourcePath, rendered);
	return rendered;
}

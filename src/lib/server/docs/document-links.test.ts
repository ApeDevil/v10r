import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evidenceHref } from '#lib/docs/repository-links.ts';
import { documentLink } from './document-links';
import { getManifest, getRawMarkdown } from './manifest';
import { ROOT_DOCS } from './markdown-urls';

const GITHUB = /^https:\/\/github\.com\/ApeDevil\/v10r\/(?:blob|tree)\/main\/([^#]+)/;
const LINK = /\]\(([^)\s]+)[^)]*\)/g;
const withoutCode = (markdown: string) => markdown.replace(/^(\s*)```[\s\S]*?^\1```/gm, '').replace(/`[^`\n]*`/g, '');

describe('links between repository files, on the page that renders them', () => {
	it('open a published document on its page, in the language of the address', () => {
		const link = documentLink('../../stack/ops/cost-safety.md#rules', 'docs/blueprint/ai/layered-rag.md');
		expect(link).toBe('../../stack/cost-safety#rules');
		expect(new URL(link, 'https://v10r.test/de/docs/blueprint/ai/layered-rag').pathname).toBe(
			'/de/docs/stack/cost-safety',
		);
		expect(documentLink('../../foundation/PRD.md', 'docs/stack/ops/README.md')).toBe('/docs/foundation/prd');
	});

	it('open a section hub on its page and a directory hub on GitHub', () => {
		expect(documentLink('./README.md', 'docs/blueprint/i18n.md')).toBe('../blueprint');
		expect(documentLink('../../README.md', 'docs/blueprint/ai/layered-rag.md')).toBe('../../../docs');
		expect(documentLink('./ai/', 'docs/blueprint/i18n.md')).toBe(
			'https://github.com/ApeDevil/v10r/tree/main/docs/blueprint/ai',
		);
	});

	it('open source files and unpublished documents on GitHub', () => {
		expect(documentLink('../src/hooks.server.ts', 'docs/system-abstraction.md')).toBe(
			'https://github.com/ApeDevil/v10r/blob/main/src/hooks.server.ts',
		);
		expect(documentLink('../naming.md#terms', 'docs/foundation/principles.md')).toBe(
			'https://github.com/ApeDevil/v10r/blob/main/docs/naming.md#terms',
		);
	});

	it('leave addresses, fragments and links out of the repository alone', () => {
		for (const href of ['https://example.org/a', '/showcases/pwa', '#rules', 'mailto:a@example.org', '../../../x.md'])
			expect(documentLink(href, 'docs/blueprint/i18n.md')).toBe(href);
	});

	it('reach a page from every document a pattern record names', () => {
		const registry: { patterns: Record<'docs' | 'code' | 'evidence', { path: string }[] | undefined>[] } = JSON.parse(
			readFileSync('pattern-library/registry.json', 'utf8'),
		);
		const pages = new Set(
			Object.values(getManifest())
				.flat()
				.map(({ section, slug }) => `/docs/${section}/${slug}`),
		);
		const linked = registry.patterns
			.flatMap(({ docs, code, evidence }) => [...(docs ?? []), ...(code ?? []), ...(evidence ?? [])])
			.map(({ path }) => evidenceHref(path).href.split('#')[0])
			.filter((href) => href.startsWith('/docs/'));
		expect(linked.length).toBeGreaterThan(100);
		expect([...new Set(linked)].filter((href) => !pages.has(href) && !/^\/docs\/[a-z-]+$/.test(href))).toEqual([]);
	});

	it('lead somewhere from every published document', () => {
		const published = Object.values(getManifest()).flat();
		const pages = new Set([
			'/docs',
			...Object.keys(getManifest()).map((section) => `/docs/${section}`),
			...ROOT_DOCS.map(({ slug }) => `/docs/${slug}`),
			...published.map(({ section, slug }) => `/docs/${section}/${slug}`),
		]);
		const documents = [
			...published.map(({ sourcePath, section, slug }) => ({ sourcePath, page: `/docs/${section}/${slug}` })),
			...ROOT_DOCS.map(({ sourcePath, slug }) => ({ sourcePath, page: `/docs/${slug}` })),
		];
		const dead: string[] = [];
		let checked = 0;
		for (const { sourcePath, page } of documents)
			for (const [, href] of withoutCode(getRawMarkdown(sourcePath) ?? '').matchAll(LINK)) {
				if (/^https?:/.test(href)) continue;
				const link = documentLink(href, sourcePath);
				const repositoryFile = GITHUB.exec(link)?.[1];
				const { origin, pathname } = new URL(link, `https://v10r.test${page}`);
				const inDocs = origin === 'https://v10r.test' && /^\/docs(?:\/|$)/.test(pathname);
				checked++;
				if (repositoryFile ? !existsSync(repositoryFile) : inDocs && !pages.has(pathname.replace(/\.md$/, '')))
					dead.push(`${sourcePath}: ${href} → ${link}`);
			}
		expect(checked).toBeGreaterThan(1000);
		expect(dead).toEqual([]);
	});
});

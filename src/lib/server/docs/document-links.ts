import { posix } from 'node:path';
import { repositoryFileHref } from '#lib/docs/repository-links.ts';
import { docsRoute } from './doc-filter';
import { getEntry } from './manifest';
import { ROOT_DOCS } from './markdown-urls';

const LEAVES_THE_REPOSITORY = /^(?:[a-z][a-z\d+.-]*:|\/|#|$)/i;
const SECTION_HUB = /^docs(?:\/(?:foundation|blueprint|stack|pattern-library))?(?:\/README\.md)?$/;

function pageAddress(repositoryPath: string): string | null {
	if (SECTION_HUB.test(repositoryPath)) return `/${repositoryPath.replace(/\/README\.md$/, '')}`;
	const root = ROOT_DOCS.find(({ sourcePath }) => sourcePath === repositoryPath);
	if (root) return `/docs/${root.slug}`;
	const route = docsRoute(repositoryPath);
	return route && getEntry(route.section, route.slug)?.sourcePath === repositoryPath ? route.path : null;
}

/**
 * Where a link written between repository files leads from the page that renders `sourcePath`: to
 * the page of a published document, relative so the reader keeps the language of the address, and
 * to GitHub for every file the site does not serve.
 */
export function documentLink(href: string, sourcePath: string): string {
	if (LEAVES_THE_REPOSITORY.test(href)) return href;
	const [, path, fragment] = /^([^#]*)(#.*)?$/.exec(href) ?? [];
	const target = posix.join(posix.dirname(sourcePath), decodeURI(path));
	if (target.startsWith('..')) return href;
	const page = pageAddress(target.replace(/\/$/, ''));
	if (!page) return repositoryFileHref(target) + (fragment ?? '');
	const from = pageAddress(sourcePath);
	if (from === page && fragment) return fragment;
	const folder = from === null ? posix.dirname(page) : posix.relative(posix.dirname(from), posix.dirname(page));
	return posix.join(folder, posix.basename(page)) + (fragment ?? '');
}

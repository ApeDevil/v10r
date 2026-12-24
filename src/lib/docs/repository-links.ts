/**
 * Where an evidence or pattern reference opens: app routes stay in the app, docs the in-app
 * docs site renders open there, everything else in the repository opens on GitHub.
 */

import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import { isUnpublishedDoc } from './unpublished-docs.ts';

const REPO_GITHUB = 'https://github.com/ApeDevil/v10r';
const IN_APP_DOCS = /^docs\/(blueprint|foundation|stack)\/(.+)\.md(#.*)?$/;

export function repositoryFileHref(path: string): string {
	return `${REPO_GITHUB}/${path.endsWith('/') ? 'tree' : 'blob'}/main/${path.replace(/\/$/, '')}`;
}

/** The page of a document: blueprint keeps its folders, the other sections are flat, and only a section's own README is a page. */
function docsPage(section: string, file: string): string | null {
	if (file === 'README') return '';
	if (file.endsWith('/README')) return null;
	return `/${section === 'blueprint' ? file : file.slice(file.lastIndexOf('/') + 1)}`;
}

export function evidenceHref(ref: string): { href: string; external: boolean } {
	if (ref.startsWith('https://')) return { href: ref, external: true };
	if (ref.startsWith('/')) return { href: ref, external: false };
	const docs = IN_APP_DOCS.exec(ref);
	const page = docs && !isUnpublishedDoc(ref.split('#')[0]) ? docsPage(docs[1], docs[2]) : null;
	if (docs && page !== null) return { href: `/docs/${docs[1]}${page}${docs[3] ?? ''}`, external: false };
	return { href: repositoryFileHref(ref.split('#')[0]), external: true };
}

export function patternHref(id: string): string {
	return `/docs/pattern-library/${id}`;
}

/** The same record in the Pattern Explorer (the Ontology Atlas's Anatomy), optionally on one Explorer perspective. */
export function explorerHref(id: string, view?: string): string {
	return anatomyHref(id, { view });
}

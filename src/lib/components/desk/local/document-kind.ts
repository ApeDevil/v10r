import { endingOf, nameOf } from './project-tree.ts';

/** What a `.json` document is made for, where its name does not say it. */
export type DocumentKind = 'sheet' | 'record';

const LARGEST_READ = 1_000_000;

/** Reads the marks that a spreadsheet and a record carry. Whether the rest is right is decided by the editor. */
export function kindOf(path: string, content: string): DocumentKind | null {
	if (endingOf(path) !== '.json' || content.length > LARGEST_READ) return null;
	try {
		const value: unknown = JSON.parse(content);
		if (value === null || typeof value !== 'object') return null;
		if ('kind' in value && value.kind === 'desk-sheet') return 'sheet';
		return 'format' in value &&
			typeof value.format === 'number' &&
			'attributes' in value &&
			Array.isArray(value.attributes)
			? 'record'
			: null;
	} catch {
		return null;
	}
}

/** The name as a person knows it: a spreadsheet does not show the ending of a code file. */
export const shownName = (path: string, kind: DocumentKind | undefined) =>
	kind ? nameOf(path).slice(0, -'.json'.length) : nameOf(path);

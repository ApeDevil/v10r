import { isWellFormedText } from '#lib/utils/well-formed-text.ts';

export const PROJECT_MANIFEST_NAME = 'project.json';
export const MAX_PATH_BYTES = 480;
export const MAX_PATH_SEGMENT_BYTES = 200;
export const DOCUMENT_ENDINGS = ['.md', '.txt', '.csv', '.json', '.jsonl'] as const;
export type DocumentEnding = (typeof DOCUMENT_ENDINGS)[number];

export type PathProblem =
	| 'empty'
	| 'not-relative'
	| 'too-long'
	| 'hidden-name'
	| 'unsafe-character'
	| 'unsafe-ending'
	| 'reserved-name'
	| 'not-normalized'
	| 'not-a-document-ending';

const UNSAFE_CHARACTER = /[<>:"|?*\\\p{Cc}\p{Bidi_Control}]/u;
const DEVICE_NAME = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i;
/** Chromium refuses the first four in a chosen folder and names its own half-written copies with the last. */
const REFUSED_ENDING = /\.(?:lnk|local|scf|url|crswap)$/i;

const encoder = new TextEncoder();
const byteLength = (text: string) => encoder.encode(text).length;

function segmentProblem(segment: string): PathProblem | null {
	if (segment === '' || segment === '.' || segment === '..') return 'not-relative';
	if (segment.startsWith('.')) return 'hidden-name';
	if (UNSAFE_CHARACTER.test(segment)) return 'unsafe-character';
	if (/[. ]$/.test(segment) || segment.startsWith(' ') || REFUSED_ENDING.test(segment)) return 'unsafe-ending';
	if (DEVICE_NAME.test(segment)) return 'reserved-name';
	if (byteLength(segment) > MAX_PATH_SEGMENT_BYTES) return 'too-long';
	return null;
}

export function pathProblem(path: string): PathProblem | null {
	if (path === '') return 'empty';
	if (!isWellFormedText(path)) return 'unsafe-character';
	if (path !== path.normalize('NFC')) return 'not-normalized';
	if (byteLength(path) > MAX_PATH_BYTES) return 'too-long';
	for (const segment of path.split('/')) {
		const problem = segmentProblem(segment);
		if (problem) return problem;
	}
	return pathCollisionKey(path) === PROJECT_MANIFEST_NAME ? 'reserved-name' : null;
}

export function documentPathProblem(path: string): PathProblem | null {
	const problem = pathProblem(path);
	if (problem) return problem;
	return DOCUMENT_ENDINGS.some((ending) => path.toLowerCase().endsWith(ending)) ? null : 'not-a-document-ending';
}

/** The nearest path that works everywhere, null when nothing of the name is left. */
export function usablePath(path: string): string | null {
	const usable = path
		.normalize('NFC')
		.replace(/\.markdown$/i, '.md')
		.split('/')
		.map((segment) =>
			segment.replace(new RegExp(UNSAFE_CHARACTER.source, 'gu'), ' ').replace(/^ +| +(?=\.[a-z]+$)|[. ]+$/g, ''),
		)
		.join('/');
	return pathProblem(usable) === null ? usable : null;
}

/** The nearest path a document can have, null when its ending says that it is none. `Cafe\u0301.markdown` becomes `Café.md`. */
export function usableDocumentPath(path: string): string | null {
	const usable = usablePath(path);
	return usable !== null && documentPathProblem(usable) === null ? usable : null;
}

/** Two paths with the same key are one file on a disk that ignores case or normalizes Unicode. */
export function pathCollisionKey(path: string): string {
	return path.normalize('NFC').toUpperCase().toLowerCase().normalize('NFC');
}

/** True when both can exist side by side: neither is the other, nor a folder on the way to it. */
export function pathsCanCoexist(a: string, b: string): boolean {
	const [first, second] = [pathCollisionKey(a), pathCollisionKey(b)];
	return first !== second && !first.startsWith(`${second}/`) && !second.startsWith(`${first}/`);
}

const MAX_FOLDER_NAME_CHARACTERS = 40;

export function projectFolderName(projectName: string, taken: readonly string[]): string {
	const readable = [
		...projectName
			.normalize('NFC')
			.replace(new RegExp(`${UNSAFE_CHARACTER.source}|/`, 'gu'), ' ')
			.replace(/\s+/g, ' '),
	]
		.slice(0, MAX_FOLDER_NAME_CHARACTERS)
		.join('')
		.replace(/^[. ]+|[. ]+$/g, '');
	const base = segmentProblem(readable) === null && isWellFormedText(readable) ? readable : 'Project';
	const keys = new Set(taken.map(pathCollisionKey));
	let name = base;
	for (let copy = 2; keys.has(pathCollisionKey(name)); copy++) name = `${base} ${copy}`;
	return name;
}

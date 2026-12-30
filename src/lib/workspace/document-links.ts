import { pathCollisionKey } from './portable-path.ts';

const INLINE_TARGET = /\]\(\s*(?:<([^<>\n]*)>|((?:[^\s()<>]|\([^\s()<>]*\))+))/g;
const DEFINED_TARGET = /^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^<>\n]*)>|(\S+))/gm;
const LEAVES_THE_FOLDERS = /^(?:[a-z][a-z0-9+.-]*:|[/\\#?])/i;

export interface RelativeLink {
	/** As written. */
	target: string;
	/** Within the project, null when it leads out of it. */
	path: string | null;
}

function decoded(target: string): string | null {
	try {
		return decodeURIComponent(target);
	} catch {
		return null;
	}
}

/** Where a link of this document leads. Null when the target is no relative link. */
export function relativeLink(document: string, target: string): RelativeLink | null {
	const path = LEAVES_THE_FOLDERS.test(target) ? null : decoded(target.split(/[?#]/, 1)[0]);
	if (!path) return null;
	const parts = document.split('/').slice(0, -1);
	for (const part of path.split('/')) {
		if (part === '..') {
			if (parts.length === 0) return { target, path: null };
			parts.pop();
		} else if (part && part !== '.') parts.push(part);
	}
	return { target, path: parts.join('/') };
}

/** Every relative link of a Markdown document once. Other documents have none. */
export function relativeLinks(document: string, text: string): RelativeLink[] {
	if (!/\.md$/i.test(document)) return [];
	const targets = [INLINE_TARGET, DEFINED_TARGET].flatMap((pattern) =>
		Array.from(text.matchAll(pattern), ([, bracketed, bare]) => bracketed ?? bare),
	);
	return [...new Set(targets)].flatMap((target) => relativeLink(document, target) ?? []);
}

/** What a link needs so that a reader finds its end again. Anything already written encoded stays encoded throughout. */
function writtenTarget(path: string, encoded: boolean): string {
	const segment = encoded
		? (part: string) => encodeURIComponent(part).replace(/[()]/g, (bracket) => `%${bracket.charCodeAt(0).toString(16)}`)
		: (part: string) =>
				part
					.replace(/[%\s()<>?#]/g, encodeURIComponent)
					.replace(/[()]/g, (bracket) => `%${bracket.charCodeAt(0).toString(16)}`);
	return path.split('/').map(segment).join('/');
}

function pathFrom(document: string, target: string): string {
	const from = document.split('/').slice(0, -1);
	const to = target.split('/');
	let shared = 0;
	while (shared < from.length && shared < to.length - 1 && from[shared] === to[shared]) shared += 1;
	return [...from.slice(shared).map(() => '..'), ...to.slice(shared)].join('/');
}

/** The target to write into `document` so that it leads to another file of the project. */
export const linkTo = (document: string, path: string) => writtenTarget(pathFrom(document, path), false);

export interface MovedDocument {
	from: string;
	to: string;
}

/**
 * The text of a document with its relative links written so that they lead to the same files after documents have moved.
 * `document` says where this one was and is; the two are equal when it stayed.
 */
export function relinkedText(document: MovedDocument, text: string, moved: readonly MovedDocument[]): string {
	if (!/\.md$/i.test(document.from)) return text;
	const places = new Map(moved.map(({ from, to }) => [pathCollisionKey(from), to]));
	const relinked = (written: string, bracketed: string | undefined, bare: string | undefined) => {
		const target = bracketed ?? bare ?? '';
		const link = relativeLink(document.from, target);
		if (!link?.path) return written;
		const path = places.get(pathCollisionKey(link.path)) ?? link.path;
		if (relativeLink(document.to, target)?.path === path) return written;
		const end = bracketed === undefined ? '' : '>';
		const [address] = target.split(/[?#]/, 1);
		const next =
			writtenTarget(pathFrom(document.to, path), decoded(address) !== address) + target.slice(address.length);
		return written.slice(0, written.length - end.length - target.length) + next + end;
	};
	return text.replace(INLINE_TARGET, relinked).replace(DEFINED_TARGET, relinked);
}

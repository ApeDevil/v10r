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

import { pathCollisionKey } from './portable-path.ts';

const INLINE_TARGET = /\]\(\s*(?:<([^<>\n]*)>|((?:[^\s()<>]|\([^\s()<>]*\))+))/g;
const DEFINED_TARGET = /^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^<>\n]*)>|(\S+))/gm;
const LEAVES_THE_FOLDERS = /^(?:[a-z][a-z0-9+.-]*:|[/\\#?])/i;

function decoded(target: string): string | null {
	try {
		return decodeURIComponent(target);
	} catch {
		return null;
	}
}

/** Null when the target is no relative link, `outside` when it leaves the project. */
function linkedPath(from: string, target: string): string | 'outside' | null {
	const path = LEAVES_THE_FOLDERS.test(target) ? null : decoded(target.split(/[?#]/, 1)[0]);
	if (!path) return null;
	const parts = from.split('/').slice(0, -1);
	for (const part of path.split('/')) {
		if (part === '..') {
			if (parts.length === 0) return 'outside';
			parts.pop();
		} else if (part && part !== '.') parts.push(part);
	}
	return parts.join('/');
}

/** Relative links of a Markdown document, as written, that lead out of the project or to one of the `absent` paths. */
export function linksWithoutTarget(path: string, text: string, absent: ReadonlySet<string>): string[] {
	if (!/\.md$/i.test(path)) return [];
	const targets = [INLINE_TARGET, DEFINED_TARGET].flatMap((pattern) =>
		Array.from(text.matchAll(pattern), ([, bracketed, bare]) => bracketed ?? bare),
	);
	return [...new Set(targets)].filter((target) => {
		const linked = linkedPath(path, target);
		return linked !== null && (linked === 'outside' || absent.has(pathCollisionKey(linked)));
	});
}

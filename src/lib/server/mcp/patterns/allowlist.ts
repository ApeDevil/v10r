/**
 * Pure derivation of the hosted `get_file_excerpt` allowlist from the curated registry. Kept
 * dependency-free (no `$app/env`, no Bun, no fs) so it can be imported BOTH by the runtime reader
 * (`excerpts.ts`) and by the build-time snapshot generator (`scripts/mcp/build-public-excerpts.ts`)
 * — one source of truth, so the snapshot and the runtime gate can never disagree.
 */
import { PATTERNS, type RegRef } from '#lib/server/patterns/index.ts';

/** Files this size or larger are never snapshotted/served. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Secret / VCS / dependency paths are excluded even if a ref somehow points at one. */
export const SECRET_DENY = [
	/(^|\/)\.env(\..*)?$/i,
	/\.pem$/i,
	/\.key$/i,
	/secret/i,
	/credential/i,
	/(^|\/)\.git(\/|$)/i,
	/node_modules/,
];

/**
 * Strip a `#fragment`, matching what `pattern-library/validate.ts` and the links gate
 * already do. A ref may legitimately point at a heading inside a doc; the FILE is what
 * gets excerpted, and reading `data.md#singleflight` off disk fails at build time with a
 * "moved or deleted?" that names a file which is right there.
 */
export function excerptPath(path: string): string {
	return path.split('#')[0];
}

/** A ref is an excerptable file when it is kind:'file' or an unspecified path with an extension. */
export function isFileRef(ref: RegRef): boolean {
	const path = excerptPath(ref.path);
	if (ref.kind === 'file') return true;
	if (ref.kind !== undefined) return false; // dir / route / anchor are not excerptable files
	const last = path.split('/').pop() ?? '';
	return !path.endsWith('/') && last.includes('.');
}

export const MAX_SERVED_DIRECTORY_BYTES = 128 * 1024;

const isSecretPath = (path: string) => SECRET_DENY.some((rx) => rx.test(path));

function citedRefs(): RegRef[] {
	return PATTERNS.flatMap((pattern) => [
		...pattern.docs,
		...pattern.code,
		// Evidence files (tests, specs, scripts) are excerptable; showcase routes and live endpoints are not files.
		...pattern.evidence
			.filter((entry) => entry.kind !== 'showcase' && entry.kind !== 'live-check')
			.map((entry): RegRef => ({ path: entry.path, kind: 'file' })),
	]);
}

/** Sorted, deduplicated, non-secret file paths that any registry record cites. */
export function deriveExcerptAllowlist(): string[] {
	const cited = citedRefs()
		.filter(isFileRef)
		.map((ref) => excerptPath(ref.path));
	return [...new Set(cited)].filter((path) => !isSecretPath(path)).sort();
}

export function deriveCitedDirectories(): string[] {
	const cited = citedRefs()
		.filter((ref) => ref.kind === 'dir')
		.map((ref) => directoryPath(ref.path));
	return [...new Set(cited)].filter((path) => !isSecretPath(path)).sort();
}

export const directoryPath = (path: string) => excerptPath(path).replace(/\/+$/, '');

/** The files that cards cite by name; the files of a cited directory are in the snapshot's own list. */
export const EXCERPT_ALLOWLIST: ReadonlySet<string> = new Set(deriveExcerptAllowlist());

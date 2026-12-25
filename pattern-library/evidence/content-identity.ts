/**
 * Content identity of a piece of evidence: what a recorded result is about.
 *
 * The bounded set:
 * - files: the record's `code` refs (a directory expands to every file in it, whatever its type,
 *   except test files — a test is hashed only as the ref of the evidence that runs it — hidden files
 *   other than `HIDDEN_SOURCE`, and build output), the evidence's own file, and its `dependsOn` files;
 * - packages: the installed version of every package in `packages`, plus the database engine and ORM
 *   for a `db-test` (they decide what a PGlite test exercises);
 * - the evidence declaration itself, so a changed scope (`covers`, `tests`, environments) invalidates
 *   the result.
 * Each file contributes `path␀sha256(content)`; the identity is the sha256 of the sorted lines.
 * Commit SHAs are not used: they do not survive history rewrites.
 *
 * A required file that is missing is reported in `missing`, and evidence with a missing file is never
 * applicable — the identity alone would compare equal on two runs that both lacked the file.
 *
 * Generated surfaces are excluded (see `GENERATED`).
 *
 * Not detected (documented in slice-5.md): a dependency named neither under the code refs nor in
 * `dependsOn`/`packages`; transitive package changes below a fingerprinted package; runtime and
 * test-runner versions (recorded on each observation, not part of the identity, so a Node upgrade does
 * not stale the whole registry); environment variables and config read at run time.
 * Invariant meaning is tracked apart (`invariantDigestOf`), per covered invariant.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { PatternEvidence } from './evidence-model.ts';

/** Directories no commit holds: installed packages and Cargo's build output. */
const NOT_SOURCE = new Set(['node_modules', 'target']);
/** Hidden names that hold source: public addresses, and what a container image leaves out. */
const HIDDEN_SOURCE = new Set(['.well-known', '.dockerignore']);
const TEST = /\.(test|spec)\.ts$/;
/**
 * Generated surfaces are never part of an identity: several are rendered FROM the projection (pages,
 * skills, bundles), so hashing them would make a result stale because it was recorded — a cycle. Each
 * is pinned by its own `--check` gate instead, and its generator source is hashed like any code.
 */
const GENERATED = [
	/^skills\//,
	/^docs\/pattern-library\//,
	/^mcp\/server\.bundle\.js$/,
	/^mcp\/local\/dist\//,
	/^mcp\/chatgpt-plugin\/[^/]+\.zip$/,
	/^mcp\/public-excerpts\.snapshot\.json$/,
	/^src\/lib\/paraglide\//,
	/\.view\.html$/,
	/^pattern-library\/evidence\/verification-(ledger|projection)\.json$/,
];
const isGenerated = (path: string) => GENERATED.some((pattern) => pattern.test(path));
const isSkipped = (name: string) => NOT_SOURCE.has(name) || (name.startsWith('.') && !HIDDEN_SOURCE.has(name));

export function isFingerprinted(path: string, namedByEvidence: ReadonlySet<string>): boolean {
	if (isGenerated(path)) return false;
	return namedByEvidence.has(path) || !(TEST.test(path) || path.split('/').some(isSkipped));
}

/** What a PGlite test exercises besides the code: the database engine and the query layer. */
const DB_TEST_PACKAGES = ['@electric-sql/pglite', 'drizzle-orm'];

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

function filesUnder(root: string, path: string, missing: string[]): string[] {
	const absolute = join(root, path);
	if (!existsSync(absolute)) {
		missing.push(path);
		return [];
	}
	if (statSync(absolute).isFile()) return isGenerated(path) ? [] : [path];
	const out: string[] = [];
	for (const entry of readdirSync(absolute, { withFileTypes: true })) {
		if (isSkipped(entry.name)) continue;
		const child = join(absolute, entry.name);
		if (entry.isDirectory()) out.push(...filesUnder(root, relative(root, child), missing));
		else if (!TEST.test(entry.name) && !isGenerated(relative(root, child))) out.push(relative(root, child));
	}
	return out;
}

/** Routes and URLs are not files: a showcase or live check is identified by its declaration only. */
const isFilePath = (path: string) => !path.startsWith('/') && !/^https?:\/\//.test(path);

export function packagesOf(evidence: PatternEvidence): string[] {
	return [...new Set([...(evidence.packages ?? []), ...(evidence.kind === 'db-test' ? DB_TEST_PACKAGES : [])])].sort();
}

export function installedVersion(root: string, name: string): string {
	try {
		const manifest = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')) as {
			version?: string;
		};
		return manifest.version ?? 'unknown';
	} catch {
		return 'missing';
	}
}

export interface EvidenceIdentity {
	identity: string;
	/** Required paths that do not exist. Non-empty → the evidence is not applicable, whatever the ledger says. */
	missing: string[];
	packages: Record<string, string>;
}

export function contentIdentity(
	root: string,
	codeRefs: readonly string[],
	evidence: PatternEvidence,
): EvidenceIdentity {
	const missing: string[] = [];
	const paths = [
		...codeRefs.filter(isFilePath),
		...(isFilePath(evidence.path) ? [evidence.path] : []),
		...(evidence.dependsOn ?? []),
	];
	const files = [...new Set(paths.flatMap((path) => filesUnder(root, path, missing)))].sort();
	const lines = files.map((path) => `${path}\0${sha256(readFileSync(join(root, path)))}`);
	const packages = Object.fromEntries(packagesOf(evidence).map((name) => [name, installedVersion(root, name)]));
	for (const [name, version] of Object.entries(packages)) {
		lines.push(`package\0${name}\0${version}`);
		if (version === 'missing') missing.push(`node_modules/${name}`);
	}
	const { ref: _ref, record: _record, ...declaration } = evidence;
	lines.push(`evidence\0${sha256(JSON.stringify(declaration))}`);
	return { identity: sha256(lines.join('\n')).slice(0, 32), missing: missing.sort(), packages };
}

/**
 * Content identity of a piece of evidence (POE Slice 5 prototype): what a recorded result is about.
 *
 * The bounded file set: the record's code refs (a directory ref expands to its source files), the
 * evidence's own file (a test file, its fixtures through `dependsOn`), the shared modules the verified
 * behaviour depends on (`dependsOn`) and the evidence entry itself (so a changed `covers` invalidates
 * the result). Each file contributes `path\0sha256(content)`; the identity is the sha256 of the sorted
 * lines. Commit SHAs are not used: they do not survive history rewrites.
 *
 * Invariant meaning is tracked apart (`invariantDigest`), per covered invariant, so a reworded
 * invariant makes exactly the results about it stale.
 *
 * Limits (documented in slice-5.md): a dependency not listed in `dependsOn` or under the code refs is
 * invisible; a directory code ref makes any change inside it count (coarse, never silent); runtime
 * configuration and installed package versions are not hashed — the ledger records the runner and
 * runtime instead. The ledger is never an input, so there is no circular digest.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { PatternEvidence } from './evidence-model.ts';

const SOURCE = /\.(ts|js|svelte|json|md|css|sql)$/;
const TEST = /\.(test|spec)\.ts$/;

function filesUnder(root: string, path: string): string[] {
	const absolute = join(root, path);
	if (!existsSync(absolute)) return [`${path}\0missing`];
	if (statSync(absolute).isFile()) return [path];
	const out: string[] = [];
	for (const entry of readdirSync(absolute, { withFileTypes: true })) {
		if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
		const child = join(absolute, entry.name);
		if (entry.isDirectory()) out.push(...filesUnder(root, relative(root, child)));
		// A directory ref means the implementation: a test file is hashed only as the ref of the evidence
		// that runs it, so editing one test does not stale every check of the record.
		else if (SOURCE.test(entry.name) && !TEST.test(entry.name)) out.push(relative(root, child));
	}
	return out;
}

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

export function invariantDigest(text: string): string {
	return sha256(text.normalize('NFC').trim()).slice(0, 16);
}

/** The files a piece of evidence's result is about, repo-relative and sorted. */
export function evidenceFiles(root: string, codeRefs: readonly string[], evidence: PatternEvidence): string[] {
	const paths = [
		...codeRefs,
		...(evidence.ref.path.startsWith('/') ? [] : [evidence.ref.path]),
		...(evidence.dependsOn ?? []),
	];
	return [...new Set(paths.flatMap((path) => filesUnder(root, path)))].sort();
}

export function contentIdentity(root: string, codeRefs: readonly string[], evidence: PatternEvidence): string {
	const lines = evidenceFiles(root, codeRefs, evidence).map((path) =>
		path.includes('\0') ? path : `${path}\0${sha256(readFileSync(join(root, path)))}`,
	);
	lines.push(`evidence\0${sha256(JSON.stringify(evidence))}`);
	return sha256(lines.join('\n')).slice(0, 32);
}

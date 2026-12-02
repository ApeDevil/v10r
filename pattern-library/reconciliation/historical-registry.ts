/**
 * The registry as it stood at a historical commit, for the preservation gate.
 *
 * The reconciliation manifests cite two commits that predate the squash onto `main`, so no branch
 * holds them and a clone cannot be relied on to have them. Their `registry.json` files are kept
 * byte for byte in `history/`, with the commit, the Git blob id and the SHA-256 of each recorded in
 * `history/provenance.json`. Reading one verifies both digests first: a copy that was edited is an
 * error, never a quietly different history.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface PreservedRegistry {
	commit: string;
	authored: string;
	subject: string;
	file: string;
	gitBlob: string;
	sha256: string;
	bytes: number;
}

const HISTORY = 'pattern-library/reconciliation/history';
const read = new Map<string, string>();

/** Every preserved registry, by the short commit id the manifests cite. */
export function preservedRegistries(root: string): Record<string, PreservedRegistry> {
	return (
		JSON.parse(readFileSync(resolve(root, HISTORY, 'provenance.json'), 'utf8')) as {
			commits: Record<string, PreservedRegistry>;
		}
	).commits;
}

/** `registry.json` at the cited commit, verified against its recorded Git blob id and SHA-256. */
export function historicalRegistry(root: string, commit: string): string {
	const known = read.get(commit);
	if (known !== undefined) return known;
	const preserved = preservedRegistries(root)[commit];
	if (!preserved) throw new Error(`${commit} is not a preserved commit: ${HISTORY}/provenance.json does not list it.`);
	const bytes = readFileSync(resolve(root, HISTORY, preserved.file));
	const gitBlob = createHash('sha1').update(`blob ${bytes.byteLength}\0`).update(bytes).digest('hex');
	const sha256 = createHash('sha256').update(bytes).digest('hex');
	if (gitBlob !== preserved.gitBlob || sha256 !== preserved.sha256 || bytes.byteLength !== preserved.bytes) {
		throw new Error(
			`${HISTORY}/${preserved.file} is not the file commit ${preserved.commit} held ` +
				`(Git blob ${gitBlob}, expected ${preserved.gitBlob}). The historical copies are immutable: restore it.`,
		);
	}
	const text = bytes.toString('utf8');
	read.set(commit, text);
	return text;
}

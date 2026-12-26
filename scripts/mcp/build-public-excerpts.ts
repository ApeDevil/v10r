/**
 * Build (or verify) the committed excerpt snapshot the hosted public MCP serves in production.
 *
 * The hosted `get_file_excerpt` cannot read the repo source tree on Vercel (it isn't bundled),
 * so this captures every registry-referenced, non-secret, text file, and the files of every cited
 * directory up to `MAX_SERVED_DIRECTORY_BYTES`, into `mcp/public-excerpts.snapshot.json`, each file
 * deflated (`excerpt-snapshot.ts`) because the function bundle has a size ceiling. That JSON is statically imported by the server and thus
 * inlined into the Vercel function bundle.
 *
 *   bun run mcp:excerpts:build     # regenerate the snapshot (commit the result)
 *   bun run mcp:excerpts:check     # fail if the committed snapshot is stale (wired into the gate)
 *
 * `--check` compares the unpacked contents, not the packed bytes: two zlib versions may pack one
 * file differently, and only a moved, renamed or edited reference is drift.
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { directoryListing, filesUnder } from '../../mcp/security.ts';
import { registryDigest } from '../../pattern-library/registry-digest.ts';
import {
	deriveCitedDirectories,
	deriveExcerptAllowlist,
	MAX_FILE_BYTES,
	MAX_SERVED_DIRECTORY_BYTES,
} from '../../src/lib/server/mcp/patterns/allowlist.ts';
import {
	type CitedDirectory,
	type ExcerptSnapshot,
	unpackExcerpt,
} from '../../src/lib/server/mcp/patterns/excerpt-snapshot.ts';
import { REGISTRY } from '../../src/lib/server/patterns/registry.ts';

const ROOT = resolve(import.meta.dir, '../..');
const SNAPSHOT_PATH = resolve(ROOT, 'mcp/public-excerpts.snapshot.json');

/**
 * Content-level secret guard (defence in depth beyond the filename denylist). Since the snapshot
 * publishes verbatim file content, refuse to bundle a file that carries a private-key block. Kept
 * conservative (essentially zero false positives on curated source) so the gate stays trustworthy.
 */
const SECRET_CONTENT_PATTERNS: Array<[string, RegExp]> = [['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/]];

interface Captured {
	registryDigest: string;
	directories: Record<string, CitedDirectory>;
	files: Record<string, string>;
}

const isBinary = (path: string) => readFileSync(resolve(ROOT, path)).subarray(0, 8192).includes(0);

function citedDirectories(): Record<string, CitedDirectory> {
	return Object.fromEntries(
		deriveCitedDirectories().map((path) => {
			const bytes = filesUnder(path, ROOT).reduce((sum, file) => sum + statSync(resolve(ROOT, file)).size, 0);
			return [path, { ...directoryListing(path, ROOT), served: bytes <= MAX_SERVED_DIRECTORY_BYTES }];
		}),
	);
}

function capture(): Captured {
	const directories = citedDirectories();
	const inDirectories = Object.values(directories)
		.filter((directory) => directory.served)
		.flatMap((directory) => directory.files)
		.filter((path) => !isBinary(path));
	const paths = [...new Set([...deriveExcerptAllowlist(), ...inDirectories])].sort();
	const files: Record<string, string> = {};
	const problems: string[] = [];
	for (const path of paths) {
		const abs = resolve(ROOT, path);
		try {
			const stats = statSync(abs);
			if (!stats.isFile()) {
				problems.push(`${path}: exists but is not a file`);
				continue;
			}
			if (stats.size > MAX_FILE_BYTES) {
				problems.push(`${path}: ${stats.size} bytes exceeds the ${MAX_FILE_BYTES}-byte limit`);
				continue;
			}
			const raw = readFileSync(abs);
			if (raw.subarray(0, 8192).includes(0)) {
				problems.push(`${path}: looks binary`);
				continue;
			}
			const content = raw.toString('utf8');
			const secret = SECRET_CONTENT_PATTERNS.find(([, pattern]) => pattern.test(content));
			if (secret) {
				problems.push(`${path}: content matches a secret pattern (${secret[0]}) — refusing to publish`);
				continue;
			}
			files[path] = content;
		} catch {
			problems.push(`${path}: could not be read (moved or deleted?)`);
		}
	}
	if (problems.length > 0) {
		console.error(`FAIL excerpt snapshot has ${problems.length} problem(s):`);
		for (const problem of problems) console.error(`  - ${problem}`);
		process.exit(1);
	}
	return { registryDigest: registryDigest(REGISTRY), directories, files };
}

const mapFiles = (files: Record<string, string>, change: (content: string) => string) =>
	Object.fromEntries(Object.entries(files).map(([path, content]) => [path, change(content)]));

const pack = (content: string) => deflateRawSync(content, { level: 9 }).toString('base64');

function committed(): string {
	try {
		const snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as ExcerptSnapshot;
		return JSON.stringify({ ...snapshot, files: mapFiles(snapshot.files, unpackExcerpt) });
	} catch {
		return '';
	}
}

const captured = capture();
const fileCount = Object.keys(captured.files).length;

if (process.argv.includes('--check')) {
	if (committed() !== JSON.stringify(captured)) {
		console.error('FAIL mcp/public-excerpts.snapshot.json is stale or missing. Regenerate: bun run mcp:excerpts:build');
		process.exit(1);
	}
	console.error(`excerpt snapshot OK: ${fileCount} file(s) in sync with the registry`);
} else {
	const snapshot: ExcerptSnapshot = { ...captured, files: mapFiles(captured.files, pack) };
	writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);
	console.error(`wrote mcp/public-excerpts.snapshot.json: ${fileCount} file(s)`);
}

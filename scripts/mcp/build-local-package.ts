import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { BunPlugin } from 'bun';
import { fileRecord, INTEGRITY_FILE, INTEGRITY_FORMAT, type PackageIntegrity } from '../../mcp/local/integrity.ts';
import { QUERY_TOOLS, validateSnippetDef } from '../../pattern-library/query.ts';
import { bundleWithProvenance, REPO_ROOT, sha256Hex } from './bundle-provenance.ts';

const SOURCE = resolve(REPO_ROOT, 'mcp/local');
const RELEASE_RECORD = resolve(SOURCE, 'release.json');
const APP_CSS = 'src/app.css';
const RELEASE_CHECKSUMS = 'SHA256SUMS';

interface PackageManifest {
	name: string;
	version: string;
}

export interface LocalPackageRelease {
	name: string;
	version: string;
	bun: string;
	inputs: string;
	integrity: string;
	snapshot: PackageIntegrity['snapshot'];
	files: PackageIntegrity['files'];
}

interface BuiltPackage {
	directoryName: string;
	files: Map<string, Uint8Array>;
	release: LocalPackageRelease;
}

const appCssInline: BunPlugin = {
	name: 'inline-app-css-glob',
	setup(builder) {
		builder.onLoad({ filter: /mcp\/snippet\/rules\.ts$/ }, ({ path }) => ({
			contents: readFileSync(path, 'utf8').replace(
				/import\.meta\.glob\([^)]*\)/s,
				JSON.stringify({ [`/${APP_CSS}`]: readFileSync(resolve(REPO_ROOT, APP_CSS), 'utf8') }),
			),
			loader: 'ts',
		}));
	},
};

async function buildPackage(): Promise<BuiltPackage> {
	const manifestText = readFileSync(resolve(SOURCE, 'package.json'), 'utf8');
	const manifest = JSON.parse(manifestText) as PackageManifest;
	const snapshot = JSON.parse(readFileSync(resolve(REPO_ROOT, 'mcp/public-excerpts.snapshot.json'), 'utf8')) as {
		registryDigest: string;
	};
	const server = await bundleWithProvenance({
		entry: resolve(SOURCE, 'server-entry.ts'),
		target: 'node',
		plugins: [appCssInline],
		define: {
			V10R_LOCAL_RELEASE: JSON.stringify({
				name: manifest.name,
				version: manifest.version,
				registryDigest: snapshot.registryDigest,
			}),
		},
		extraInputs: [APP_CSS, 'mcp/local/package.json'],
	});
	if (server.body.includes(`import.meta.glob("/${APP_CSS}"`)) throw new Error('the app.css glob was not inlined');
	const launcher = await bundleWithProvenance({ entry: resolve(SOURCE, 'launcher.ts'), target: 'node' });
	if (launcher.packages.length > 0) throw new Error(`the launcher must use Node built-ins only: ${launcher.packages}`);
	const encoder = new TextEncoder();
	const files = new Map<string, Uint8Array>([
		['README.md', readFileSync(resolve(SOURCE, 'README.md'))],
		['launcher.mjs', encoder.encode(`#!/usr/bin/env node\n${launcher.body}`)],
		['package.json', encoder.encode(manifestText)],
		['server.mjs', encoder.encode(server.body)],
	]);
	const integrity: PackageIntegrity = {
		format: INTEGRITY_FORMAT,
		name: manifest.name,
		version: manifest.version,
		snapshot: {
			registryDigest: snapshot.registryDigest,
			tools: [...QUERY_TOOLS, validateSnippetDef(0)].map((tool) => tool.name),
		},
		files: [...files].map(([path, content]) => fileRecord(path, content)),
	};
	const integrityBytes = encoder.encode(`${JSON.stringify(integrity, null, '\t')}\n`);
	files.set(INTEGRITY_FILE, integrityBytes);
	return {
		directoryName: `${manifest.name}-${manifest.version}`,
		files,
		release: {
			name: manifest.name,
			version: manifest.version,
			bun: Bun.version,
			inputs: sha256Hex(`${server.digest}\0${launcher.digest}\0${sha256Hex(files.get('README.md') as Uint8Array)}`),
			integrity: sha256Hex(integrityBytes),
			snapshot: integrity.snapshot,
			files: integrity.files,
		},
	};
}

function writePackage(built: BuiltPackage, out: string): string {
	const dir = join(out, built.directoryName);
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	for (const [name, content] of built.files) writeFileSync(join(dir, name), content);
	return dir;
}

function writeArchive(built: BuiltPackage, out: string): string {
	const archive = join(out, `${built.directoryName}.tgz`);
	const tar = spawnSync(
		'tar',
		[
			'--sort=name',
			'--mtime=@0',
			'--owner=0',
			'--group=0',
			'--numeric-owner',
			'--mode=a+r,u+w,go-w',
			'-cf',
			'-',
			'-C',
			out,
			built.directoryName,
		],
		{ maxBuffer: 64 * 1024 * 1024 },
	);
	if (tar.status !== 0) throw new Error(`tar failed: ${tar.stderr.toString()}`);
	const gzip = spawnSync('gzip', ['-n', '-9'], { input: tar.stdout, maxBuffer: 64 * 1024 * 1024 });
	if (gzip.status !== 0) throw new Error(`gzip failed: ${gzip.stderr.toString()}`);
	writeFileSync(archive, gzip.stdout);
	return archive;
}

function writeReleaseAssets(built: BuiltPackage, archive: string, out: string): string {
	const assets = join(out, 'release');
	rmSync(assets, { recursive: true, force: true });
	mkdirSync(assets, { recursive: true });
	const archiveName = `${built.directoryName}.tgz`;
	const integrity = built.files.get(INTEGRITY_FILE) as Uint8Array;
	const archiveBytes = readFileSync(archive);
	writeFileSync(join(assets, archiveName), archiveBytes);
	writeFileSync(join(assets, INTEGRITY_FILE), integrity);
	writeFileSync(
		join(assets, RELEASE_CHECKSUMS),
		`${sha256Hex(archiveBytes)}  ${archiveName}\n${sha256Hex(integrity)}  ${INTEGRITY_FILE}\n`,
	);
	return assets;
}

function readRecordedRelease(): LocalPackageRelease | null {
	try {
		return JSON.parse(readFileSync(RELEASE_RECORD, 'utf8')) as LocalPackageRelease;
	} catch {
		return null;
	}
}

function sameBytes(a: BuiltPackage, b: BuiltPackage): string[] {
	const names = new Set([...a.files.keys(), ...b.files.keys()]);
	return [...names].filter((name) => {
		const left = a.files.get(name);
		const right = b.files.get(name);
		return !left || !right || sha256Hex(left) !== sha256Hex(right);
	});
}

async function check(): Promise<void> {
	const first = await buildPackage();
	const second = await buildPackage();
	const differing = sameBytes(first, second);
	if (differing.length > 0) throw new Error(`two builds differ in ${differing.join(', ')}: not reproducible`);
	const scratch = mkdtempSync(join(tmpdir(), 'v10r-local-package-'));
	try {
		const archives = [scratch, mkdtempSync(join(scratch, 'again-'))].map((out) => {
			writePackage(first, out);
			return writeArchive(first, out);
		});
		const archiveDigests = archives.map((path) => sha256Hex(readFileSync(path)));
		if (archiveDigests[0] !== archiveDigests[1]) throw new Error('two archives of one build differ');
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
	const recorded = readRecordedRelease();
	if (recorded === null) throw new Error('mcp/local/release.json is missing: run `bun run mcp:local:build --record`');
	const status =
		recorded.inputs !== first.release.inputs
			? `the tree moved since release ${recorded.version} (${recorded.integrity.slice(0, 12)}); record a new release with \`bun run mcp:local:build --record\``
			: recorded.bun !== Bun.version
				? `release ${recorded.version} inputs unchanged; recorded on bun ${recorded.bun}, so bytes are not compared on bun ${Bun.version}`
				: recorded.integrity === first.release.integrity
					? `release ${recorded.version} reproduces byte for byte (integrity ${recorded.integrity})`
					: null;
	if (status === null) {
		throw new Error(
			`same inputs and bun ${Bun.version}, but integrity ${first.release.integrity} ≠ recorded ${recorded.integrity}`,
		);
	}
	console.log(`reproducible: two builds and two archives identical. ${status}.`);
}

async function build(args: string[]): Promise<void> {
	const outIndex = args.indexOf('--out');
	const out = resolve(outIndex === -1 ? resolve(SOURCE, 'dist') : args[outIndex + 1]);
	const built = await buildPackage();
	const dir = writePackage(built, out);
	const archive = writeArchive(built, out);
	const assets = writeReleaseAssets(built, archive, out);
	if (args.includes('--record')) writeFileSync(RELEASE_RECORD, `${JSON.stringify(built.release, null, '\t')}\n`);
	const size = (path: string) => `${(readFileSync(path).byteLength / 1_048_576).toFixed(2)} MB`;
	console.log(
		[
			`package ${dir}`,
			`archive ${archive} (${size(archive)})`,
			`release assets ${assets} (sign ${INTEGRITY_FILE} there; see mcp/local/RELEASING.md)`,
			`server.mjs ${size(join(dir, 'server.mjs'))}, ${built.release.snapshot.tools.length} tools, snapshot ${built.release.snapshot.registryDigest}`,
			`trusted integrity digest ${built.release.integrity}`,
		].join('\n'),
	);
}

const args = process.argv.slice(2);
if (args.includes('--check')) await check();
else await build(args);

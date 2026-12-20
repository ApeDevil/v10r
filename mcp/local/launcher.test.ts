import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
	contentDigest,
	fileRecord,
	INTEGRITY_FILE,
	INTEGRITY_FORMAT,
	type PackageIntegrity,
	verifyPackage,
} from './integrity.ts';

const LAUNCHER = resolve(import.meta.dir, 'launcher.ts');
let scratch: string;

function writeRelease(version: string): { dir: string; digest: string } {
	const dir = join(scratch, `release-${version}`);
	mkdirSync(dir, { recursive: true });
	const files: Record<string, string> = {
		'server.mjs': `process.stdout.write('served ${version}\\n');\n`,
		'launcher.mjs': readFileSync(LAUNCHER, 'utf8'),
		'package.json': `{"name":"v10r-patterns-local","version":"${version}"}\n`,
		'README.md': `release ${version}\n`,
	};
	for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
	const integrity: PackageIntegrity = {
		format: INTEGRITY_FORMAT,
		name: 'v10r-patterns-local',
		version,
		snapshot: { registryDigest: `digest-${version}`, tools: ['search_patterns'] },
		files: Object.entries(files).map(([name, content]) => fileRecord(name, new TextEncoder().encode(content))),
	};
	const bytes = `${JSON.stringify(integrity)}\n`;
	writeFileSync(join(dir, INTEGRITY_FILE), bytes);
	return { dir, digest: contentDigest(bytes) };
}

function launch(...args: string[]) {
	const run = spawnSync('bun', [LAUNCHER, ...args, '--home', join(scratch, 'home')], { encoding: 'utf8' });
	return { code: run.status, out: run.stdout, err: run.stderr };
}

function installed(id: string, file: string): string {
	return join(scratch, 'home', 'releases', id, file);
}

beforeEach(() => {
	scratch = mkdtempSync(join(tmpdir(), 'v10r-launcher-'));
});

afterEach(() => {
	rmSync(scratch, { recursive: true, force: true });
});

describe('package verification against the trusted integrity digest', () => {
	test('accepts an untouched release', () => {
		const { dir, digest } = writeRelease('1.0.0');
		expect(verifyPackage(dir, digest).ok).toBe(true);
	});

	test('refuses a manifest that is not the trusted one', () => {
		const { dir } = writeRelease('1.0.0');
		expect(verifyPackage(dir, '0'.repeat(64))).toMatchObject({ ok: false });
	});

	test('refuses a changed, missing or extra file', () => {
		const changed = writeRelease('1.0.0');
		appendFileSync(join(changed.dir, 'server.mjs'), 'process.exit(9);\n');
		expect(verifyPackage(changed.dir, changed.digest)).toMatchObject({
			ok: false,
			reason: expect.stringContaining('server.mjs'),
		});

		const missing = writeRelease('2.0.0');
		rmSync(join(missing.dir, 'README.md'));
		expect(verifyPackage(missing.dir, missing.digest)).toMatchObject({ ok: false, reason: 'README.md is missing' });

		const extra = writeRelease('3.0.0');
		writeFileSync(join(extra.dir, 'preload.mjs'), '');
		expect(verifyPackage(extra.dir, extra.digest)).toMatchObject({
			ok: false,
			reason: 'unexpected files: preload.mjs',
		});
	});

	test('refuses a trusted manifest that names a path outside the release', () => {
		const dir = join(scratch, 'escape');
		mkdirSync(dir);
		const bytes = JSON.stringify({
			format: INTEGRITY_FORMAT,
			name: 'x',
			version: '0',
			snapshot: { registryDigest: '', tools: [] },
			files: [{ path: '../server.mjs', bytes: 0, sha256: contentDigest('') }],
		});
		writeFileSync(join(dir, INTEGRITY_FILE), bytes);
		expect(verifyPackage(dir, contentDigest(bytes))).toMatchObject({ ok: false });
	});
});

describe('release store', () => {
	test('install requires the published digest and refuses a mismatch', () => {
		const { dir, digest } = writeRelease('1.0.0');
		expect(launch('install', dir).code).toBe(1);
		const wrong = launch('install', dir, '--expect', digest.replace(/^./, digest[0] === 'a' ? 'b' : 'a'));
		expect(wrong.code).toBe(1);
		expect(wrong.err).toContain('is not the trusted');
		expect(launch('serve').err).toContain('No release installed');
	});

	test('serves the current release after install', () => {
		const { dir, digest } = writeRelease('1.0.0');
		expect(launch('install', dir, '--expect', digest).code).toBe(0);
		expect(launch().out).toBe('served 1.0.0\n');
	});

	test('a tampered current release is refused and the previous known-good one served', () => {
		const first = writeRelease('1.0.0');
		const second = writeRelease('2.0.0');
		launch('install', first.dir, '--expect', first.digest);
		launch('install', second.dir, '--expect', second.digest);
		appendFileSync(installed(`2.0.0-${second.digest.slice(0, 12)}`, 'server.mjs'), 'process.exit(9);\n');
		const served = launch();
		expect(served.out).toBe('served 1.0.0\n');
		expect(served.err).toContain('refused 2.0.0');
		expect(launch('status').out).toContain('REFUSED');
	});

	test('serving stops when no installed release verifies', () => {
		const { dir, digest } = writeRelease('1.0.0');
		launch('install', dir, '--expect', digest);
		writeFileSync(installed(`1.0.0-${digest.slice(0, 12)}`, 'server.mjs'), 'process.stdout.write("tampered\\n");\n');
		const served = launch();
		expect(served.code).toBe(1);
		expect(served.out).toBe('');
	});

	test('rollback makes the previous release current, and fails with nothing earlier', () => {
		const first = writeRelease('1.0.0');
		const second = writeRelease('2.0.0');
		launch('install', first.dir, '--expect', first.digest);
		launch('install', second.dir, '--expect', second.digest);
		expect(launch().out).toBe('served 2.0.0\n');
		expect(launch('rollback').code).toBe(0);
		expect(launch().out).toBe('served 1.0.0\n');
		expect(launch('rollback').code).toBe(1);
	});

	test('keeps the three newest releases', () => {
		const ids = ['1.0.0', '2.0.0', '3.0.0', '4.0.0'].map((version) => {
			const release = writeRelease(version);
			launch('install', release.dir, '--expect', release.digest);
			return `${version}-${release.digest.slice(0, 12)}`;
		});
		const listed = launch('status').out;
		expect(listed).not.toContain(ids[0]);
		for (const id of ids.slice(1)) expect(listed).toContain(id);
		expect(() => readFileSync(installed(ids[0], INTEGRITY_FILE))).toThrow();
	});
});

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
import { SIGNATURE_FILE } from './signature.ts';
import { createTestSigner, type TestSigner } from './test-signer.ts';

const LAUNCHER = resolve(import.meta.dir, 'launcher.ts');
let scratch: string;
let publisher: TestSigner;
let publisherFingerprint: string;

function writeRelease(version: string, signer: TestSigner | null = publisher): { dir: string; digest: string } {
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
	if (signer) writeFileSync(join(dir, SIGNATURE_FILE), signer.signArmored(bytes));
	return { dir, digest: contentDigest(bytes) };
}

function signersFile(name: string, signer: TestSigner): string {
	const path = join(scratch, name);
	writeFileSync(path, signer.allowedSigners('release@v10r.test'));
	return path;
}

function fingerprintOf(path: string): string {
	const run = launch('trust', path, '--fingerprint', 'SHA256:none', '--home', join(scratch, 'probe'));
	const match = /(SHA256:[A-Za-z0-9+/]+) is in the file but not confirmed/.exec(run.err);
	if (!match) throw new Error(run.err);
	return match[1];
}

function launch(...args: string[]) {
	const home = args.includes('--home') ? [] : ['--home', join(scratch, 'home')];
	const run = spawnSync('bun', [LAUNCHER, ...args, ...home], { encoding: 'utf8' });
	return { code: run.status, out: run.stdout, err: run.stderr };
}

function installed(id: string, file: string): string {
	return join(scratch, 'home', 'releases', id, file);
}

beforeEach(() => {
	scratch = mkdtempSync(join(tmpdir(), 'v10r-launcher-'));
	publisher = createTestSigner();
	const signers = signersFile('publisher.allowed_signers', publisher);
	publisherFingerprint = fingerprintOf(signers);
	expect(launch('trust', signers, '--fingerprint', publisherFingerprint).code).toBe(0);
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
	test('an optional --expect digest must match the signed manifest', () => {
		const { dir, digest } = writeRelease('1.0.0');
		const wrong = launch('install', dir, '--expect', digest.replace(/^./, digest[0] === 'a' ? 'b' : 'a'));
		expect(wrong.code).toBe(1);
		expect(wrong.err).toContain('is not the expected');
		expect(launch('serve').err).toContain('No release installed');
		expect(launch('install', dir, '--expect', digest).code).toBe(0);
	});

	test('serves the current release after install', () => {
		const { dir } = writeRelease('1.0.0');
		const installedRun = launch('install', dir);
		expect(installedRun.code).toBe(0);
		expect(installedRun.out).toContain(`signed by ${publisherFingerprint}`);
		expect(launch().out).toBe('served 1.0.0\n');
	});

	test('a tampered current release is refused and the previous known-good one served', () => {
		const first = writeRelease('1.0.0');
		const second = writeRelease('2.0.0');
		launch('install', first.dir);
		launch('install', second.dir);
		appendFileSync(installed(`2.0.0-${second.digest.slice(0, 12)}`, 'server.mjs'), 'process.exit(9);\n');
		const served = launch();
		expect(served.out).toBe('served 1.0.0\n');
		expect(served.err).toContain('refused 2.0.0');
		expect(launch('status').out).toContain('REFUSED');
	});

	test('serving stops when no installed release verifies', () => {
		const { dir, digest } = writeRelease('1.0.0');
		launch('install', dir);
		writeFileSync(installed(`1.0.0-${digest.slice(0, 12)}`, 'server.mjs'), 'process.stdout.write("tampered\\n");\n');
		const served = launch();
		expect(served.code).toBe(1);
		expect(served.out).toBe('');
	});

	test('rollback makes the previous release current, and fails with nothing earlier', () => {
		const first = writeRelease('1.0.0');
		const second = writeRelease('2.0.0');
		launch('install', first.dir);
		launch('install', second.dir);
		expect(launch().out).toBe('served 2.0.0\n');
		expect(launch('rollback').code).toBe(0);
		expect(launch().out).toBe('served 1.0.0\n');
		expect(launch('rollback').code).toBe(1);
	});

	test('keeps the three newest releases', () => {
		const ids = ['1.0.0', '2.0.0', '3.0.0', '4.0.0'].map((version) => {
			const release = writeRelease(version);
			launch('install', release.dir);
			return `${version}-${release.digest.slice(0, 12)}`;
		});
		const listed = launch('status').out;
		expect(listed).not.toContain(ids[0]);
		for (const id of ids.slice(1)) expect(listed).toContain(id);
		expect(() => readFileSync(installed(ids[0], INTEGRITY_FILE))).toThrow();
	});
});

describe('signed releases', () => {
	test('install is refused without a trusted signer in the store', () => {
		const { dir } = writeRelease('1.0.0');
		const run = launch('install', dir, '--home', join(scratch, 'fresh'));
		expect(run.code).toBe(1);
		expect(run.err).toContain('No trusted signer');
	});

	test('trust needs every key confirmed by a fingerprint obtained elsewhere', () => {
		const signers = signersFile('again.allowed_signers', publisher);
		const fresh = join(scratch, 'fresh');
		expect(launch('trust', signers, '--home', fresh).err).toContain('--fingerprint');
		const wrong = launch('trust', signers, '--fingerprint', 'SHA256:AAAA', '--home', fresh);
		expect(wrong.code).toBe(1);
		expect(wrong.err).toContain('is not in the file');
		expect(launch('trust', signers, '--fingerprint', publisherFingerprint, '--home', fresh).code).toBe(0);
	});

	test('a release without a signature is refused', () => {
		const { dir } = writeRelease('1.0.0', null);
		const run = launch('install', dir);
		expect(run.code).toBe(1);
		expect(run.err).toContain('no signature');
	});

	test('a release signed by an untrusted key is refused, even with its own signer file', () => {
		const stranger = createTestSigner();
		const { dir } = writeRelease('1.0.0', stranger);
		writeFileSync(join(dir, 'allowed_signers'), stranger.allowedSigners('release@v10r.test'));
		const run = launch('install', dir);
		expect(run.code).toBe(1);
		expect(run.err).toContain('is not trusted');
	});

	test('an invalid signature is refused', () => {
		const { dir } = writeRelease('1.0.0');
		writeFileSync(join(dir, SIGNATURE_FILE), publisher.signArmored('some other manifest\n'));
		expect(launch('install', dir).err).toContain('does not match');
		writeFileSync(join(dir, SIGNATURE_FILE), publisher.signArmored(readFileSync(join(dir, INTEGRITY_FILE)), 'git'));
		expect(launch('install', dir).err).toContain('namespace "git"');
		writeFileSync(join(dir, SIGNATURE_FILE), 'garbage\n');
		expect(launch('install', dir).err).toContain('not an SSH signature');
	});

	test('an altered package is refused although its manifest is signed', () => {
		const changed = writeRelease('1.0.0');
		appendFileSync(join(changed.dir, 'server.mjs'), 'process.exit(9);\n');
		expect(launch('install', changed.dir).err).toContain('server.mjs does not match');

		const remanifested = writeRelease('2.0.0');
		const manifest = readFileSync(join(remanifested.dir, INTEGRITY_FILE), 'utf8');
		writeFileSync(join(remanifested.dir, INTEGRITY_FILE), manifest.replace('2.0.0', '2.0.1'));
		expect(launch('install', remanifested.dir).err).toContain('does not match');

		const extra = writeRelease('3.0.0');
		writeFileSync(join(extra.dir, 'preload.mjs'), '');
		expect(launch('install', extra.dir).err).toContain('unexpected files: preload.mjs');
		expect(launch('serve').err).toContain('No release installed');
	});

	test('updates are explicit and forward: an older or reused version is refused', () => {
		const second = writeRelease('2.0.0');
		expect(launch('install', second.dir).code).toBe(0);
		const older = launch('install', writeRelease('1.0.0').dir);
		expect(older.code).toBe(1);
		expect(older.err).toContain('older than the current 2.0.0');
		const reused = writeRelease('2.0.0');
		writeFileSync(join(reused.dir, 'README.md'), 'changed\n');
		const resigned = JSON.parse(readFileSync(join(reused.dir, INTEGRITY_FILE), 'utf8')) as PackageIntegrity;
		resigned.files = resigned.files.map((file) =>
			file.path === 'README.md' ? fileRecord('README.md', new TextEncoder().encode('changed\n')) : file,
		);
		const bytes = `${JSON.stringify(resigned)}\n`;
		writeFileSync(join(reused.dir, INTEGRITY_FILE), bytes);
		writeFileSync(join(reused.dir, SIGNATURE_FILE), publisher.signArmored(bytes));
		expect(launch('install', reused.dir).err).toContain('a different release with that version is installed');
		expect(launch('install', writeRelease('2.1.0').dir).code).toBe(0);
		expect(launch().out).toBe('served 2.1.0\n');
		expect(launch('rollback').code).toBe(0);
		expect(launch().out).toBe('served 2.0.0\n');
	});

	test('status names the trusted signer and the signer of each release', () => {
		launch('install', writeRelease('1.0.0').dir);
		const listed = launch('status').out;
		expect(listed).toContain(`signer release@v10r.test ${publisherFingerprint}`);
		expect(listed).toContain(`verified, signed by ${publisherFingerprint}`);
	});
});

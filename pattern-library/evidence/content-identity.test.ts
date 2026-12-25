import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contentIdentity, isFingerprinted } from './content-identity.ts';
import { deriveMaturity } from './derive-maturity.ts';
import {
	LEDGER_FORMAT,
	type LedgerObservation,
	type PatternEvidence,
	type VerificationLedger,
} from './evidence-model.ts';
import { invariantDigestOf } from './invariant-digest.ts';
import { RUN_REPORT_FORMAT, recordRun, snapshotOf } from './run-report.ts';

const CODE = ['src/limiter'];
const TEXT = 'Requests over the limit are refused.';
const entry: PatternEvidence = {
	id: 'refusal',
	ref: 'limiter/refusal',
	record: 'limiter',
	kind: 'unit-test',
	path: 'src/limiter/limiter.test.ts',
	covers: [{ invariant: 'refuses' }],
	environments: ['node'],
	dependsOn: ['fixtures/clock.ts'],
	packages: ['redis'],
};

let root: string;
const write = (path: string, text: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), text);
};
const identityOf = (evidence = entry) => contentIdentity(root, CODE, evidence);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'evidence-identity-'));
	write('src/limiter/limiter.ts', 'export const limit = 10;');
	write('src/limiter/limiter.test.ts', 'it("refuses")');
	write('src/limiter/other.test.ts', 'it("something else")');
	write('src/limiter/drain.sh', 'exit 0');
	write('src/limiter/fast.wasm', '\0asm');
	write('fixtures/clock.ts', 'export const now = 0;');
	write('src/unrelated.ts', 'export {};');
	write('node_modules/redis/package.json', '{"version":"5.0.0"}');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const CHANGES: [what: string, change: () => void][] = [
	['the code is edited', () => write('src/limiter/limiter.ts', 'export const limit = 11;')],
	['the check itself is edited', () => write('src/limiter/limiter.test.ts', 'it("refuses", () => {})')],
	['a file it depends on is edited', () => write('fixtures/clock.ts', 'export const now = 1;')],
	['a shell script in a code directory is edited', () => write('src/limiter/drain.sh', 'exit 1')],
	['a binary in a code directory is replaced', () => write('src/limiter/fast.wasm', '\0asm2')],
	['a file is added to a code directory', () => write('src/limiter/window/sliding.ts', 'export {};')],
	['a file is removed from a code directory', () => unlinkSync(join(root, 'src/limiter/drain.sh'))],
	['a package it depends on is upgraded', () => write('node_modules/redis/package.json', '{"version":"5.0.1"}')],
];

const NON_CHANGES: [what: string, change: () => void][] = [
	['a file is written again with the same text', () => write('src/limiter/limiter.ts', 'export const limit = 10;')],
	['only a modification time moves', () => utimesSync(join(root, 'src/limiter/limiter.ts'), 1, 1)],
	['a file outside the record is edited', () => write('src/unrelated.ts', 'export const x = 1;')],
	['another check in the code directory is edited', () => write('src/limiter/other.test.ts', 'it("changed")')],
	['Cargo leaves build output', () => write('src/limiter/target/debug/build.json', '{}')],
	['a hidden file appears', () => write('src/limiter/.cache', 'x')],
];

describe('a recorded result and the files it is about', () => {
	const observe = (): VerificationLedger => {
		const snapshot = snapshotOf(entry, identityOf(), () => invariantDigestOf(TEXT));
		return recordRun({
			ledger: { format: LEDGER_FORMAT, note: '', observations: [] },
			report: {
				format: RUN_REPORT_FORMAT,
				lane: 'vitest',
				run: '0b8c4a6e-1f2d-4c3b-9a8e-7d6c5b4a3f21',
				status: 'finished',
				startedAt: '2026-12-25T00:00:00.000Z',
				runner: 'vitest 4',
				runtime: 'node 24',
				platform: 'linux-x64',
				filtered: false,
				unhandledErrors: [],
				snapshot: { [entry.ref]: snapshot },
				modules: [
					{
						file: entry.path,
						project: 'unit',
						environments: ['node'],
						state: 'passed',
						errors: [],
						tests: [{ path: ['refuses'], state: 'passed', mode: 'run', fails: false, errors: [] }],
					},
				],
			},
			evidence: [entry],
			now: { [entry.ref]: snapshot },
			provenance: { by: 'cloud', command: 'test' },
			note: '',
		}).ledger;
	};
	const derive = (observations: LedgerObservation[], text = TEXT) =>
		deriveMaturity({
			record: 'limiter',
			kind: 'pattern',
			hasCode: true,
			invariants: [{ key: 'refuses', text }],
			inherited: [],
			evidence: [entry],
			observations,
			currentIdentity: (evidence) => identityOf(evidence),
			currentDigest: () => invariantDigestOf(text),
		});
	const decisionOf = (observations: LedgerObservation[]) => derive(observations).evidence[0].decision;

	it.each(CHANGES)('stops counting when %s, and counts again when that is undone', (_what, change) => {
		const { observations } = observe();
		const before = new Map(
			['src/limiter/limiter.ts', 'src/limiter/limiter.test.ts', 'src/limiter/drain.sh', 'src/limiter/fast.wasm']
				.concat('fixtures/clock.ts', 'node_modules/redis/package.json')
				.map((path) => [path, readFileSync(join(root, path), 'utf8')]),
		);
		expect(decisionOf(observations)).toBe('verifies');
		change();
		expect(derive(observations)).toMatchObject({
			maturity: 'implemented',
			invariants: [{ status: 'unverified' }],
			evidence: [{ decision: 'stale', counts: false }],
		});
		for (const [path, text] of before) write(path, text);
		rmSync(join(root, 'src/limiter/window'), { recursive: true, force: true });
		expect(decisionOf(observations)).toBe('verifies');
	});

	it.each(NON_CHANGES)('keeps counting when %s', (_what, change) => {
		const { observations } = observe();
		change();
		expect(decisionOf(observations)).toBe('verifies');
	});

	it('does not count again because its date is newer', () => {
		const { observations } = observe();
		write('src/limiter/limiter.ts', 'export const limit = 11;');
		const redated = observations.map((observation) => ({ ...observation, executedAt: '2027-01-01T00:00:00.000Z' }));
		expect(decisionOf(redated)).toBe('stale');
	});

	it('stops counting when the guarantee is worded differently', () => {
		const { observations } = observe();
		expect(derive(observations, 'Requests over the limit are queued.').evidence[0].decision).toBe('stale');
	});

	it('stops counting when the check is declared for another scope', () => {
		expect(identityOf({ ...entry, covers: [{ invariant: 'refuses', partial: 'one caller' }] }).identity).not.toBe(
			identityOf().identity,
		);
	});
});

describe('files that are gone', () => {
	it('names a required file and a package that are missing', () => {
		unlinkSync(join(root, 'fixtures/clock.ts'));
		rmSync(join(root, 'node_modules'), { recursive: true });
		expect(identityOf().missing).toEqual(['fixtures/clock.ts', 'node_modules/redis']);
	});
});

describe('isFingerprinted', () => {
	const named = new Set(['src/a.test.ts']);
	it('counts a test only when the evidence names it, and never a generated file', () => {
		expect(isFingerprinted('src/a.test.ts', named)).toBe(true);
		expect(isFingerprinted('src/b.test.ts', named)).toBe(false);
		expect(isFingerprinted('src/b.sh', named)).toBe(true);
		expect(isFingerprinted('services/x/target/debug/x.json', named)).toBe(false);
		expect(isFingerprinted('pattern-library/evidence/verification-ledger.json', named)).toBe(false);
		expect(isFingerprinted('mcp/local/dist/release/integrity.json', named)).toBe(false);
	});

	const repository = join(import.meta.dirname, '..', '..');
	const gitFiles = (...args: string[]) =>
		execFileSync('git', ['ls-files', ...args], {
			cwd: repository,
			encoding: 'utf8',
			maxBuffer: 64 * 1024 * 1024,
		})
			.split('\n')
			.filter(Boolean);

	it('counts every hidden source file the repository tracks', () => {
		const hidden = gitFiles('--', 'src', 'services').filter((path) => /(^|\/)\./.test(path));
		expect(hidden).toContain('src/routes/.well-known/ai-catalog.json/+server.ts');
		expect(hidden.filter((path) => !isFingerprinted(path, named))).toEqual([]);
	});

	it('never counts a file Git ignores, which would tie a result to one machine', () => {
		const registry = JSON.parse(readFileSync(join(repository, 'pattern-library/registry.json'), 'utf8')) as {
			patterns: { code: { path: string }[] }[];
		};
		const cited = [...new Set(registry.patterns.flatMap((record) => record.code.map((ref) => ref.path)))];
		const ignored = gitFiles('-oi', '--exclude-standard', '--', ...cited);
		expect(ignored.filter((path) => isFingerprinted(path, named))).toEqual([]);
	});
});

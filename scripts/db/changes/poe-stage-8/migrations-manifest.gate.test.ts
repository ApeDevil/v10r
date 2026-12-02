/**
 * The Stage 8 migration sequence is a declared list (`migrations.manifest`), never a filename
 * glob: the documented `0*.sql` glob silently dropped M10 (Stage 8E). This gate holds the
 * manifest equal to the directory: every migration listed once, in number order, with an id
 * matching its number, and nothing else in the directory that looks like a migration. Preflight,
 * verify, fixture and maintenance files are classified explicitly, so a new file of an unknown
 * kind fails here until someone decides what it is.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = resolve('scripts/db/changes/poe-stage-8');
const SEQUENCE = join(DIR, 'sequence.sh');

const entries = readFileSync(join(DIR, 'migrations.manifest'), 'utf8')
	.split('\n')
	.map((line) => line.trim())
	.filter((line) => line && !line.startsWith('#'))
	.map((line) => {
		const [id, file, flag, ...rest] = line.split(/\s+/);
		return { id, file, flag, rest };
	});

/** Every file in the directory that is not a migration, by kind. */
const NOT_A_MIGRATION: [kind: string, pattern: RegExp][] = [
	['preflight', /\.preflight\.sql$/],
	['verify', /\.verify\.sql$/],
	['rehearsal fixture', /^rehearsal-seed(-[a-z0-9-]+)?\.sql$/],
	['read-only preflight script', /\.preflight\.ts$/],
	['declared rehearsal drift', /\.deferred-drift\.txt$/],
	['privilege fence and runtime role (maintenance)', /^(privilege-fence|runtime-role|owner-sessions)\.[a-z-]+\.sql$/],
	['maintenance script', /^(production-preflight|reconcile-rehearsal|release-candidate|sequence)\.sh$/],
	[
		'the manifest and the gates',
		/^(migrations\.manifest|migrations-manifest\.gate\.test\.ts|privilege-fence\.gate\.test\.ts)$/,
	],
];
const MIGRATION = /^(\d{2})-[a-z0-9-]+\.sql$/;

function run(...args: string[]) {
	const result = spawnSync('bash', [SEQUENCE, ...args], { encoding: 'utf8' });
	return {
		status: result.status,
		lines: result.stdout
			.split('\n')
			.filter(Boolean)
			.map((p) => basename(p)),
		stderr: result.stderr,
	};
}

describe('Stage 8 migration manifest', () => {
	it('lists every migration file in the directory exactly once, in number order', () => {
		const onDisk = readdirSync(DIR)
			.filter((file) => MIGRATION.test(file))
			.sort();
		expect(entries.map((e) => e.file)).toEqual(onDisk);
	});

	it('gives each migration the id of its number (M1 = 01-…)', () => {
		for (const { id, file } of entries) {
			expect(id).toBe(`M${Number(file.slice(0, 2))}`);
		}
	});

	it('marks only M6 deferrable, and nothing else carries a flag', () => {
		expect(entries.filter((e) => e.flag).map((e) => [e.id, e.flag])).toEqual([['M6', 'deferrable']]);
		expect(entries.every((e) => e.rest.length === 0)).toBe(true);
	});

	it('classifies every other file in the directory', () => {
		const unclassified = readdirSync(DIR).filter(
			(file) => !MIGRATION.test(file) && !NOT_A_MIGRATION.some(([, pattern]) => pattern.test(file)),
		);
		expect(unclassified).toEqual([]);
	});

	it('pairs a declared drift only with a deferrable migration', () => {
		const drifts = readdirSync(DIR).filter((file) => file.endsWith('.deferred-drift.txt'));
		const deferrable = entries.filter((e) => e.flag === 'deferrable').map((e) => e.file.replace(/\.sql$/, ''));
		expect(drifts.map((file) => file.replace(/\.deferred-drift\.txt$/, ''))).toEqual(deferrable);
	});

	it('sequence.sh prints M1–M10 in order, M10 included', () => {
		const { status, lines } = run();
		expect(status).toBe(0);
		expect(lines).toEqual(entries.map((e) => e.file));
		expect(lines.at(-1)).toBe('10-uncertain-graph-write.sql');
	});

	it('sequence.sh --defer M6 drops M6 only', () => {
		const { status, lines } = run('--defer', 'M6');
		expect(status).toBe(0);
		expect(lines).toEqual(entries.filter((e) => e.id !== 'M6').map((e) => e.file));
	});

	it('sequence.sh refuses to defer a mandatory or unknown migration', () => {
		expect(run('--defer', 'M10').status).toBe(2);
		expect(run('--defer', 'M11').status).toBe(2);
	});

	it('the release documents never rehearse with a filename glob', () => {
		const docs = resolve('docs/blueprint/architecture/pattern-ontology-engineering');
		for (const doc of ['migration-manifest.md', 'release-checklist.md']) {
			expect(readFileSync(join(docs, doc), 'utf8')).not.toMatch(/poe-stage-8\/0\*\.sql/);
		}
	});
});

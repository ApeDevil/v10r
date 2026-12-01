/**
 * The release write fence (`write-fence.open.sql`) is a connection DEFAULT
 * (`default_transaction_read_only`), not a security boundary: any session may override it with
 * `SET default_transaction_read_only = off`, `SET TRANSACTION READ WRITE`, `BEGIN READ WRITE`,
 * `SET SESSION CHARACTERISTICS`, or by switching role. It holds because no application code
 * does so — this gate. It checks the working tree (the release candidate) and the previous
 * release (`V10R_PREVIOUS_RELEASE_REF`, default `origin/main`), since the previous deployment
 * keeps serving behind the fence until promotion. Only the fence's own scripts and the migration
 * runner's documented opt-out may name the setting.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const OVERRIDE =
	/default_transaction_read_only|transaction_read_only|\bread\s+write\b|session\s+characteristics|\bset\s+(local\s+|session\s+)?role\b|session\s+authorization/i;
const ROOTS = ['src', 'scripts'];
const CODE = /\.(ts|js|mjs|cjs|svelte|sql|sh)$/;
/** The fence itself, its rehearsals and the harness that runs preflights read-only. */
const ALLOWED = [
	/^scripts\/db\/changes\/poe-stage-8\/write-fence\.[a-z.-]+\.(sql|ts)$/,
	/^scripts\/db\/changes\/poe-stage-8\/(production-preflight\.sh|release\.preflight\.sql)$/,
	/^scripts\/db\/changes\/poe-stage-8\/reconcile-rehearsal\.sh$/,
	/^scripts\/db\/rehearse-(changes|write-fence)\.sh$/,
];
/** Prose that only reads like an override (`the read writes`). */
const PROSE = /the read writes|the cookies the read writes/i;

function walk(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		if (name === 'node_modules' || name === 'paraglide' || name.startsWith('.')) continue;
		const path = join(dir, name);
		if (statSync(path).isDirectory()) walk(path, out);
		else if (CODE.test(name)) out.push(path);
	}
	return out;
}

function offending(files: { path: string; text: string }[]): string[] {
	return files.flatMap(({ path, text }) =>
		ALLOWED.some((allowed) => allowed.test(path))
			? []
			: text
					.split('\n')
					.map((line, i) => ({ line, i }))
					.filter(({ line }) => OVERRIDE.test(line) && !PROSE.test(line))
					.map(({ line, i }) => `${path}:${i + 1}: ${line.trim()}`),
	);
}

describe('write fence: no application code overrides the read-only default', () => {
	it('recognizes every override form (positive control) and leaves ordinary code alone', () => {
		const overrides = [
			'await sql`SET default_transaction_read_only = off`',
			"db.execute(sql.raw('SET TRANSACTION READ WRITE'))",
			"client.query('BEGIN READ WRITE')",
			'SET SESSION CHARACTERISTICS AS TRANSACTION READ WRITE',
			'await db.execute(sql`SET ROLE app_admin`)',
			'SET LOCAL ROLE owner',
			'SET SESSION AUTHORIZATION admin',
			'SHOW transaction_read_only',
		];
		const flagged = offending(overrides.map((text, i) => ({ path: `src/probe-${i}.ts`, text })));
		expect(flagged).toHaveLength(overrides.length);
		expect(
			offending([
				{
					path: 'src/probe.ts',
					text: "await db.transaction(async (tx) => tx.insert(note).values(row))\nconst role = 'admin'",
				},
			]),
		).toEqual([]);
	});

	it('in the release candidate (working tree)', () => {
		const root = resolve('.');
		const files = ROOTS.flatMap((dir) => walk(resolve(dir))).map((path) => ({
			path: relative(root, path),
			text: readFileSync(path, 'utf8'),
		}));
		expect(offending(files)).toEqual([]);
	});

	const ref = process.env.V10R_PREVIOUS_RELEASE_REF ?? 'origin/main';
	const resolvable = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status === 0;
	it.skipIf(!resolvable)(`in the previous release (${ref}), which serves behind the fence until promotion`, () => {
		const grep = spawnSync(
			'git',
			['grep', '-n', '-I', '-i', '-E', OVERRIDE.source.replaceAll('\\b', '\\b'), ref, '--', ...ROOTS],
			{
				encoding: 'utf8',
			},
		);
		const lines = grep.stdout
			.split('\n')
			.filter(Boolean)
			.map((line) => line.slice(ref.length + 1));
		const files = lines.map((line) => {
			const [path, , ...rest] = line.split(':');
			return { path, text: rest.join(':') };
		});
		expect(offending(files)).toEqual([]);
	});
});

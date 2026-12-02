/**
 * The release fence is a PRIVILEGE boundary (`privilege-fence.open.sql`): the runtime role loses
 * its write privileges, whatever its sessions set. Two gates keep it exact:
 *   1. the runtime-role manifest (`runtime-role.manifest.sql`) lists every application table of
 *      the Drizzle schema exactly once, with the approved exceptions, and never a privilege a
 *      retention job needs less than it has (a job that deletes needs DELETE);
 *   2. no application code switches role or session authorization, or overrides the read-only
 *      default: a convenience default is not a boundary, and code that touches it is a smell.
 *      Checked in the working tree (the release candidate) and in the previous release
 *      (`V10R_PREVIOUS_RELEASE_REF`, default `origin/main`).
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from '#lib/server/db/schema/index.ts';
import { retentionSchedule } from '#lib/server/retention/schedule.ts';

const OVERRIDE =
	/default_transaction_read_only|transaction_read_only|\bread\s+write\b|session\s+characteristics|\bset\s+(local\s+|session\s+)?role\b|session\s+authorization/i;
const ROOTS = ['src', 'scripts'];
const CODE = /\.(ts|js|mjs|cjs|svelte|sql|sh)$/;
/** The fence itself, its rehearsals and the harness that runs preflights read-only. */
const ALLOWED = [
	/^scripts\/db\/changes\/poe-stage-8\/(privilege-fence|runtime-role|owner-sessions)\.[a-z.-]+\.(sql|ts)$/,
	/^scripts\/db\/operator\/[a-z-]+\.(ts|sh)$/,
	/^scripts\/db\/changes\/poe-stage-8\/(production-preflight\.sh|release\.preflight\.sql)$/,
	/^scripts\/db\/changes\/poe-stage-8\/reconcile-rehearsal\.sh$/,
	/^scripts\/db\/rehearse-(changes|privilege-fence)\.sh$/,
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

describe('privilege fence: no application code switches role or overrides the read-only default', () => {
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
	it.skipIf(!resolvable)(
		`in the previous release (${ref}), which still runs until its owner credential is retired`,
		() => {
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
		},
	);
});

const MANIFEST = readFileSync(resolve('scripts/db/changes/poe-stage-8/runtime-role.manifest.sql'), 'utf8');
const manifest = new Map(
	[...MANIFEST.matchAll(/^\t\('([a-z_]+\.[a-z_]+)', '([A-Z,]+)'\)[,;]$/gm)].map(([, relation, privileges]) => [
		relation,
		privileges.split(','),
	]),
);
const tables = (Object.values(schema) as unknown[])
	.filter((v): v is PgTable => is(v, PgTable))
	.map((t) => getTableConfig(t))
	.map((c) => `${c.schema ?? 'public'}.${c.name}`);

describe('runtime-role manifest', () => {
	it('lists every application table of the Drizzle schema exactly once, and nothing else', () => {
		expect([...manifest.keys()].sort()).toEqual([...new Set(tables)].sort());
	});

	it('grants only SELECT, INSERT, UPDATE and DELETE, and SELECT everywhere', () => {
		for (const [relation, privileges] of manifest) {
			expect(
				privileges.every((p) => ['SELECT', 'INSERT', 'UPDATE', 'DELETE'].includes(p)),
				relation,
			).toBe(true);
			expect(privileges, relation).toContain('SELECT');
		}
	});

	it('keeps the rulings of 2026-12-01 on the append-only audit tables', () => {
		expect(manifest.get('admin.audit_log')).toEqual(['SELECT', 'INSERT', 'DELETE']);
		expect(manifest.get('jobs.job_execution')).toEqual(['SELECT', 'INSERT', 'DELETE']);
	});

	it('lets every retention job that deletes run as the runtime role', () => {
		const deleting = retentionSchedule.filter((r) => r.action === 'delete').map((r) => r.dataset);
		const missing = deleting.filter((dataset) => manifest.has(dataset) && !manifest.get(dataset)?.includes('DELETE'));
		expect(missing).toEqual([]);
	});
});

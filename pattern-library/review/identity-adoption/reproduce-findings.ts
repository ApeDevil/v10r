import { mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/pglite';
import type { TestProject } from 'vitest/node';
import { ipLimitKey } from '#lib/server/abuse/ip-bucket.ts';
import * as schema from '#lib/server/db/schema/index.ts';
import { tableEndings } from '#lib/server/retention/coverage.ts';
import { retentionSchedule } from '#lib/server/retention/schedule.ts';
import { encryptAesGcm, openEnvelope, parseKeyRing, resealEnvelope } from '#lib/server/security/aes-gcm.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import buildSchema from '#lib/server/test/pglite-schema.setup.ts';

const provided = new Map<string, string>();
const removeDump = await buildSchema({
	provide: (key: string, value: string) => provided.set(key, value),
} as unknown as TestProject);
const client = new PGlite({
	loadDataDir: new Blob([readFileSync(provided.get('pgliteSchemaDump') ?? '')]),
	extensions: { vector },
});
await client.exec(`set search_path to ${provided.get('pgliteSearchPath')}`);
removeDump();
const db = drizzle(client, { schema });
mock.module('#lib/server/db/index.ts', () => ({ db }));

const { approveRequest } = await import('#lib/server/auth/grant-requests.ts');
const { maskIp } = await import('#lib/server/privacy/report.ts');

const actor = { id: 'admin-01', email: 'admin@test.local' };
await db.insert(schema.user).values([makeUser({ id: actor.id }), makeUser({ id: 'person-1' })]);

async function approval(requestId: string, brokenTable: string | null, ageDays = 0) {
	await client.exec('delete from auth.grant_request; delete from auth."grant"; delete from admin.audit_log');
	await client.query(
		`insert into auth.grant_request (id, user_id, kind, requested_at) values ($1, 'person-1', 'blog-author', $2)`,
		[requestId, new Date(Date.now() - ageDays * 86_400_000)],
	);
	if (brokenTable)
		await client.exec(`
			create or replace function public.refuse_row() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$;
			create trigger refuse_row before insert on ${brokenTable} for each row execute function public.refuse_row();`);
	const answer = await approveRequest({ requestId, actor }).then(
		() => 'approved',
		() => 'rejected',
	);
	if (brokenTable) await client.exec(`drop trigger refuse_row on ${brokenTable}`);
	const count = async (table: string) =>
		(await client.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n;
	const { rows } = await client.query<{ status: string }>('select status from auth.grant_request');
	return {
		answer,
		request: rows[0].status,
		rights: await count('auth."grant"'),
		auditRows: await count('admin.audit_log'),
	};
}

const ring = parseKeyRing('1f'.repeat(32));
const rotated = parseKeyRing('2e'.repeat(32), '1f'.repeat(32));
const rowOne = { column: 'connection.key', row: 'one' };
const rowTwo = { ...rowOne, row: 'two' };
const marked = '\uFEFFsecret';
const resealed = await resealEnvelope(await encryptAesGcm(marked, ring, rowOne), rotated, rowOne);

const settled = new Set<string>([...retentionSchedule.map(({ dataset }) => dataset), ...Object.keys(tableEndings)]);
const boundOnlyByOptionalParents = (Object.values(schema) as unknown[])
	.filter((value): value is PgTable => is(value, PgTable))
	.map((table) => getTableConfig(table))
	.filter((table) => !settled.has(`${table.schema}.${table.name}`))
	.filter((table) =>
		table.foreignKeys
			.filter(({ onDelete }) => onDelete === 'cascade')
			.every((key) => key.reference().columns.some((column) => !column.notNull)),
	)
	.map((table) => `${table.schema}.${table.name}`);

console.log(
	JSON.stringify(
		{
			'approval whose audit row is refused': await approval('request-1', 'admin.audit_log'),
			'approval whose right is refused': await approval('request-2', 'auth."grant"'),
			'approval of a request 15 days old': await approval('request-3', null, 15),
			'envelope of one row opened for another': await openEnvelope(
				await encryptAesGcm('of row one', ring, rowOne),
				ring,
				rowTwo,
			).catch(() => 'refused'),
			'characters of a secret with a byte order mark, before and after the re-seal': [
				marked.length,
				resealed ? (await openEnvelope(resealed, rotated, rowOne)).plaintext.length : null,
			],
			'masked IPv4-mapped address': maskIp('::ffff:203.0.113.7'),
			'masked word that is no address': maskIp('unknown'),
			'limit keys of one address, spelled in two ways': [ipLimitKey('::ffff:1.2.3.4'), ipLimitKey('::ffff:102:304')],
			'tables that count as ending with a parent they may not have': boundOnlyByOptionalParents,
		},
		null,
		'\t',
	),
);
process.exit(0);

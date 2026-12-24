/**
 * CSV export hardening: values that open a formula in spreadsheet software
 * (leading =, +, -, @) must be neutralized — detail fields carry
 * user-controlled strings (e.g. passkey names).
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAuditLog } from '#lib/server/db/schema/admin/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { queryAuditLog, recordAuditEvent, streamAuditLogCsv } = await import('./audit');

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	await db.delete(adminAuditLog);
});

function seed(action: string, occurredAt: string) {
	return { action, actorId: 'usr_1', actorEmail: 'admin@example.com', occurredAt: new Date(occurredAt) };
}

async function csvOf(filters: Parameters<typeof streamAuditLogCsv>[0]): Promise<string> {
	let csv = '';
	for await (const chunk of streamAuditLogCsv(filters)) csv += chunk;
	return csv;
}

describe('queryAuditLog', () => {
	it('includes the whole first and last day of a date range, in the list and in the export', async () => {
		await db
			.insert(adminAuditLog)
			.values([
				seed('before', '2026-12-09T23:59:59.999Z'),
				seed('first', '2026-12-10T00:00:00.000Z'),
				seed('last', '2026-12-11T23:59:59.999Z'),
				seed('after', '2026-12-12T00:00:00.000Z'),
			]);
		const range = { dateFrom: '2026-12-10', dateTo: '2026-12-11' };
		expect((await queryAuditLog(range)).entries.map((e) => e.action)).toEqual(['last', 'first']);
		expect((await csvOf(range)).trimEnd().split('\n')).toHaveLength(3);
	});

	it.each(['garbage', '2026-13-45'])('ignores the date bound %s instead of failing the page', async (day) => {
		await db.insert(adminAuditLog).values(seed('kept', '2026-12-10T12:00:00Z'));
		expect((await queryAuditLog({ dateFrom: day, dateTo: day })).total).toBe(1);
	});

	it('pages rows of one instant without repeating or losing any', async () => {
		await db.insert(adminAuditLog).values(Array.from({ length: 6 }, (_, i) => seed(`a${i}`, '2026-12-10T12:00:00Z')));
		const pages = await Promise.all([1, 2, 3].map((page) => queryAuditLog({ page, pageSize: 2 })));
		expect(pages.flatMap((p) => p.entries.map((e) => e.action))).toEqual(['a5', 'a4', 'a3', 'a2', 'a1', 'a0']);
	});
});

describe('recordAuditEvent', () => {
	it('records who did what to which record, and rolls back with the change it belongs to', async () => {
		const event = {
			actorId: 'usr_1',
			actorEmail: 'a@example.com',
			action: 'grant.issued',
			targetType: 'user',
			targetId: 'u2',
		};
		await expect(
			db.transaction(async (tx) => {
				await recordAuditEvent(event, tx);
				throw new Error('the change failed');
			}),
		).rejects.toThrow('the change failed');
		expect((await queryAuditLog()).total).toBe(0);

		await recordAuditEvent(event);
		const [entry] = (await queryAuditLog()).entries;
		expect(entry).toMatchObject(event);
		expect(Date.parse(entry?.occurredAt ?? '')).toBeGreaterThan(Date.now() - 60_000);
	});
});

describe('streamAuditLogCsv', () => {
	it.each([
		'＝1+1',
		'\t=1+1',
		'\r=1+1',
		'\n=1+1',
	])('neutralizes and quotes a value that starts with %j', async (actorEmail) => {
		await db.insert(adminAuditLog).values({ ...seed('x', '2026-12-10T12:00:00Z'), actorEmail });
		const quoted = /[\r\n]/.test(actorEmail);
		expect(await csvOf({})).toContain(quoted ? `,"'${actorEmail}",` : `,'${actorEmail},`);
	});

	it('neutralizes formula-injection payloads', async () => {
		await db.insert(adminAuditLog).values({
			action: 'passkey.renamed',
			actorId: 'usr_1',
			actorEmail: '=HYPERLINK("http://evil.example")',
			targetType: 'auth.user',
			targetId: '@usr_1',
			detail: { name: '=cmd|/c calc' },
		});

		let csv = '';
		for await (const chunk of streamAuditLogCsv()) csv += chunk;
		const dataLine = csv.split('\n')[1];

		expect(dataLine).toContain(`'=HYPERLINK`);
		expect(dataLine).toContain(`'@usr_1`);
		// The detail JSON itself starts with { — not formula-leading — but a
		// raw unprefixed =cmd must never start a CSV field.
		for (const field of dataLine.split(',')) {
			expect(field.startsWith('=')).toBe(false);
			expect(field.startsWith('+')).toBe(false);
			expect(field.startsWith('@')).toBe(false);
		}
	});
});

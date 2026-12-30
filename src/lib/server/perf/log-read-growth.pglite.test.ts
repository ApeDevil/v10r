import type { PGlite } from '@electric-sql/pglite';
import type { Logger } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NOTIFICATION_TYPES } from '#lib/types/db-enums.ts';
import {
	costsOfScreen,
	isTotal,
	type SentStatement,
	type StatementCost,
	totalBytes,
} from './statement-cost.fixtures.ts';

let testClient: PGlite;
const sent: SentStatement[] = [];

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const logger: Logger = { logQuery: (query, params) => sent.push({ query, params }) };
	const { db, client } = await createTestDb({ logger });
	testClient = client;
	return { db };
});

const { queryAuditLog, streamAuditLogCsv } = await import('#lib/server/admin/audit.ts');
const { getSessionTimeline } = await import('#lib/server/db/analytics/queries.ts');
const { getDeadDeliveries, getDeliveryLog } = await import('#lib/server/db/notifications/admin-queries.ts');
const { getNotifications, getNotificationsSince } = await import('#lib/server/db/notifications/queries.ts');
const { getUserSessions } = await import('#lib/server/db/user/index.ts');

const OWNER = 'log-owner';
const NEIGHBOUR = 'neighbour-of-owner';
const SMALL = 420;
const LARGE = 4200;
const PAGE = 20;
const RARE_ROWS = 30;

const costsOf = (screen: () => Promise<unknown>) => costsOfScreen(testClient, sent, screen);

/** Seven rows share each date, and the audit times carry microseconds that a `Date` cannot hold. */
async function seedLogs(rows: number) {
	const date = `'2026-01-01'::timestamptz + (i / 7) * interval '1 minute'`;
	await testClient.exec(`
		TRUNCATE admin.audit_log RESTART IDENTITY; DELETE FROM notifications.notifications; DELETE FROM analytics.sessions;
		INSERT INTO admin.audit_log (action, actor_id, actor_email, target_type, target_id, occurred_at)
			SELECT CASE WHEN i <= ${RARE_ROWS} THEN 'rare' ELSE 'a' || (i % 2) END, '${OWNER}', 'owner@test.local', 'user', 't',
				${date} + (i % 3) * interval '1 microsecond'
			FROM generate_series(1, ${rows}) i;
		INSERT INTO notifications.notifications (id, user_id, type, message_key, created_at, archived_at)
			SELECT 'n' || i, CASE WHEN i % 2 = 0 THEN '${OWNER}' ELSE '${NEIGHBOUR}' END, 'system', 'k', ${date},
				CASE WHEN i % 20 = 0 THEN now() END
			FROM generate_series(1, ${rows}) i;
		INSERT INTO notifications.notification_deliveries (id, notification_id, channel, status, created_at)
			SELECT 'd' || i, 'n' || i, (ARRAY['email', 'telegram', 'discord'])[1 + i % 3]::notifications.notification_channel,
				(ARRAY['sent', 'failed', 'dead', 'pending'])[1 + (i / 3) % 4]::notifications.delivery_status, ${date}
			FROM generate_series(1, ${rows}) i;
		INSERT INTO analytics.sessions (id, visitor_id, entry_path, started_at)
			SELECT 's' || i, 'v', '/', ${date} FROM generate_series(1, ${rows}) i;
		ANALYZE;
	`);
}

beforeAll(async () => {
	await testClient.exec(`
		INSERT INTO auth."user" (id, name, email, email_verified, created_at, updated_at)
			VALUES ('${OWNER}', 'Owner', 'owner@test.local', false, now(), now()),
				('${NEIGHBOUR}', 'Neighbour', 'neighbour@test.local', false, now(), now());
	`);
});

afterAll(async () => {
	await testClient?.close();
});

const SCREENS: Record<string, () => Promise<unknown>> = {
	'audit log': () => queryAuditLog({ pageSize: PAGE }),
	'audit log, third page': () => queryAuditLog({ pageSize: PAGE, page: 3 }),
	'audit log of one target type': () => queryAuditLog({ pageSize: PAGE, targetType: 'user' }),
	notifications: () => getNotifications(OWNER, PAGE, 0),
	'notifications, third page': () => getNotifications(OWNER, PAGE, 2 * PAGE),
	'notification digest': () => getNotificationsSince(OWNER, new Date('2026-01-01T00:05:00Z'), PAGE, NOTIFICATION_TYPES),
	'dead deliveries': () => getDeadDeliveries(),
	'failed deliveries': () => getDeliveryLog({ status: 'failed', pageSize: PAGE }),
	'sent emails': () => getDeliveryLog({ status: 'sent', channel: 'email', pageSize: PAGE }),
	'session timeline': () => getSessionTimeline({ limit: PAGE }),
};

describe('a log screen over ten times the rows', () => {
	const small: Record<string, StatementCost[]> = {};
	const large: Record<string, StatementCost[]> = {};

	beforeAll(async () => {
		await seedLogs(SMALL);
		for (const [name, screen] of Object.entries(SCREENS)) small[name] = await costsOf(screen);
		await seedLogs(LARGE);
		for (const [name, screen] of Object.entries(SCREENS)) large[name] = await costsOf(screen);
	}, 60_000);

	it.each(Object.keys(SCREENS))('%s sends as many statements and only its exact total reads more rows', (name) => {
		expect(large[name].map((cost) => cost.query)).toEqual(small[name].map((cost) => cost.query));
		const grown = large[name].filter((cost, i) => cost.rowsRead > small[name][i].rowsRead + PAGE);
		expect(grown.filter((cost) => !isTotal(cost))).toEqual([]);
	});

	it.each(Object.keys(SCREENS))('%s returns the bytes of one page', (name) => {
		expect(totalBytes(large[name]) / totalBytes(small[name])).toBeLessThan(1.1);
	});

	it('looks up one notification per delivery shown in the unfiltered delivery log', async () => {
		const costs = await costsOf(() => getDeliveryLog({ pageSize: PAGE }));
		const page = costs.find((cost) => !isTotal(cost));
		expect(page?.rowsRead).toBeLessThanOrEqual(LARGE + 2 * PAGE);
	});

	it('exports the audit log by reading each entry about once', async () => {
		const costs = await costsOf(async () => {
			for await (const _batch of streamAuditLogCsv());
		});
		const read = costs.reduce((sum, cost) => sum + cost.rowsRead, 0);
		expect(costs.length).toBeGreaterThan(1);
		expect(read).toBeLessThanOrEqual(LARGE + PAGE * costs.length);
	});
});

describe('pages of a log whose rows share dates', () => {
	beforeAll(async () => {
		await seedLogs(SMALL);
	}, 30_000);

	async function idsFrom(table: string, where: string, order: string) {
		const rows = await testClient.query<{ id: string | number }>(
			`SELECT id FROM ${table} WHERE ${where} ORDER BY ${order}`,
		);
		return rows.rows.map((row) => row.id);
	}

	async function idsAcrossPages(readPage: (page: number) => Promise<{ id: string | number }[]>) {
		const ids: (string | number)[] = [];
		for (let page = 1; ; page += 1) {
			const rows = await readPage(page);
			if (rows.length === 0) return ids;
			ids.push(...rows.map((row) => row.id));
		}
	}

	const auditPage = (filters: Parameters<typeof queryAuditLog>[0]) => async (page: number) =>
		(await queryAuditLog({ ...filters, page, pageSize: PAGE })).entries;
	const notificationPage = (userId: string) => (page: number) => getNotifications(userId, PAGE, (page - 1) * PAGE);
	const deliveryPage = (filters: { channel?: string; status?: string }) => async (page: number) =>
		(await getDeliveryLog({ ...filters, page, pageSize: PAGE })).entries;

	const AUDIT = 'admin.audit_log';
	const INBOX = 'notifications.notifications';
	const DELIVERIES = 'notifications.notification_deliveries';

	it.each([
		['audit log', auditPage({}), AUDIT, 'true', 'occurred_at DESC, id DESC'],
		['audit log of one action', auditPage({ action: 'a1' }), AUDIT, `action = 'a1'`, 'occurred_at DESC, id DESC'],
		[
			'audit log of a rare action',
			auditPage({ action: 'rare' }),
			AUDIT,
			`action = 'rare'`,
			'occurred_at DESC, id DESC',
		],
		[
			'notifications of the owner',
			notificationPage(OWNER),
			INBOX,
			`user_id = '${OWNER}' AND archived_at IS NULL`,
			'created_at DESC, id DESC',
		],
		[
			'notifications of the neighbour',
			notificationPage(NEIGHBOUR),
			INBOX,
			`user_id = '${NEIGHBOUR}' AND archived_at IS NULL`,
			'created_at DESC, id DESC',
		],
		['deliveries', deliveryPage({}), DELIVERIES, 'true', 'created_at DESC, id DESC'],
		[
			'failed deliveries',
			deliveryPage({ status: 'failed' }),
			DELIVERIES,
			`status = 'failed'`,
			'created_at DESC, id DESC',
		],
		[
			'sent emails',
			deliveryPage({ status: 'sent', channel: 'email' }),
			DELIVERIES,
			`status = 'sent' AND channel = 'email'`,
			'created_at DESC, id DESC',
		],
	])('join to the unpaged result: %s', async (_name, readPage, table, where, order) => {
		const unpaged = await idsFrom(table, where, order);
		expect(unpaged.length).toBeGreaterThan(PAGE);
		expect(await idsAcrossPages(readPage)).toEqual(unpaged);
	});

	it('cut the dead deliveries, the digest and the session timeline at the same rows every time', async () => {
		const dead = await idsFrom(DELIVERIES, `status = 'dead'`, 'created_at DESC, id DESC');
		expect((await getDeadDeliveries()).map((row) => row.id)).toEqual(dead.slice(0, 20));

		const digest = await idsFrom(INBOX, `user_id = '${OWNER}' AND archived_at IS NULL`, 'created_at, id');
		expect((await getNotificationsSince(OWNER, new Date(0), PAGE, NOTIFICATION_TYPES)).map((row) => row.id)).toEqual(
			digest.slice(0, PAGE),
		);

		const timeline = await idsFrom('analytics.sessions', 'true', 'started_at DESC, id DESC');
		expect((await getSessionTimeline({ limit: PAGE })).map((row) => row.id)).toEqual(timeline.slice(0, PAGE));
	});

	it('export every audit entry once when a batch ends between microseconds of one millisecond', async () => {
		await testClient.exec(`
			TRUNCATE admin.audit_log RESTART IDENTITY;
			INSERT INTO admin.audit_log (action, actor_id, actor_email, occurred_at)
				SELECT 'e' || i, '${OWNER}', 'o', '2026-01-01T00:00:00Z'::timestamptz + (i / 2) * interval '1 microsecond'
				FROM generate_series(1, 2500) i;
		`);
		let csv = '';
		for await (const batch of streamAuditLogCsv()) csv += batch;
		const actions = csv
			.trimEnd()
			.split('\n')
			.slice(1)
			.map((line) => line.split(',')[1]);
		expect(actions).toEqual(Array.from({ length: 2500 }, (_, i) => `e${2500 - i}`));
	});
});

describe('the signed-in sessions of a user', () => {
	it('are all of that user, newest first, and none of another user', async () => {
		await testClient.exec(`
			INSERT INTO auth.session (id, expires_at, token, created_at, updated_at, user_id)
				SELECT 'l' || i, now() + interval '1 day', 'k' || i, '2026-01-01'::timestamp + (i / 7) * interval '1 minute', now(),
					CASE WHEN i % 2 = 0 THEN '${OWNER}' ELSE '${NEIGHBOUR}' END
				FROM generate_series(1, 60) i;
		`);
		const expected = await testClient.query<{ id: string }>(
			`SELECT id FROM auth.session WHERE user_id = '${OWNER}' ORDER BY created_at DESC, id DESC`,
		);
		expect(expected.rows).toHaveLength(30);
		expect((await getUserSessions(OWNER)).map((row) => row.id)).toEqual(expected.rows.map((row) => row.id));
	});
});

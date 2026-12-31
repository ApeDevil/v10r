import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeDecision, tribeMember, tribePost, tribeReport } from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { createSeedTypes } from '#lib/server/tribe/seed-types.ts';
import { tribeHash } from '#lib/tribe/seed.ts';

const ADMIN = 'keeper-1';
const AUTHOR = 'author-1';
const REGULARS = ['anna-reg', 'bert-reg', 'cleo-reg'];
const SEED = { type: 'pattern', id: 'comments' };
const POST_TARGET = { kind: 'post', postId: 'tpo_1' };
const LONG_AGO = new Date('2026-01-01T00:00:00Z');

const { sendNotification, closeDatabase } = vi.hoisted(() => {
	process.env.ADMIN_USER_ID = 'keeper-1';
	return {
		sendNotification: vi.fn(async (_notice: { userId: string; messageKey: string; actionUrl?: string }) => {}),
		closeDatabase: { run: async () => {} },
	};
});

vi.mock('$app/env/private', async (original) => ({ ...(await original<object>()), ADMIN_USER_ID: 'keeper-1' }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification }));
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	closeDatabase.run = () => client.close();
	return { db };
});
vi.mock('#lib/server/tribe/registered-seed-types.ts', () => ({
	registeredSeedTypes: createSeedTypes([
		{
			type: 'pattern',
			actions: ['discussion', 'reporting'],
			describe: async (ids) =>
				new Map(
					ids
						.filter((id) => id === 'comments')
						.map((id) => [id, { title: 'Comments', href: '/patterns/comments', authorId: null, authorAgeLevel: 0 }]),
				),
		},
		{ type: 'recipe', actions: ['discussion'], describe: async () => new Map() },
	]),
}));

const { db } = await import('#lib/server/db/index.ts');
const reports = await import('./+server.ts');
const appeals = await import('../appeals/+server.ts');
const decisions = await import('../decisions/+server.ts');
const adminDecisions = await import('../../admin/tribe/decisions/+server.ts');

afterAll(() => closeDatabase.run());

beforeEach(async () => {
	sendNotification.mockClear();
	for (const table of [tribeDecision, tribeReport, tribePost, tribeMember, tribe, user]) await db.delete(table);
	await db.insert(user).values([ADMIN, AUTHOR, ...REGULARS].map((id) => makeUser({ id, name: `Name ${id}` })));
	await db.insert(tribe).values({ id: 'trb_1', seedType: SEED.type, seedId: SEED.id, memberCount: 4, postCount: 1 });
	await db
		.insert(tribeMember)
		.values([AUTHOR, ...REGULARS].map((userId) => ({ tribeId: 'trb_1', userId, joinedAt: LONG_AGO })));
	await db.insert(tribePost).values({
		id: POST_TARGET.postId,
		tribeId: 'trb_1',
		authorId: AUTHOR,
		body: 'Buy my watches',
		clientNonce: 'aaaa-bbbb',
		createdAt: LONG_AGO,
	});
});

const visitorEvent = (userId: string | null, url: string, body?: unknown) =>
	({
		url: new URL(url, 'https://v10r.test'),
		request: new Request(new URL(url, 'https://v10r.test'), {
			method: body ? 'POST' : 'GET',
			headers: { 'content-type': 'application/json' },
			body: body ? JSON.stringify(body) : undefined,
		}),
		locals: {
			user: userId ? { id: userId, email: `${userId}@test.local` } : null,
			session: userId ? { id: `ses-${userId}` } : null,
			locale: 'en',
		},
		getClientAddress: () => '127.0.0.1',
	}) as never;

const fileReport = (userId: string | null, overrides: object = {}) =>
	reports.POST(
		visitorEvent(userId, '/api/tribe/reports', { seed: SEED, target: POST_TARGET, reason: 'spam', ...overrides }),
	);
const readNotice = (userId: string) =>
	decisions.GET(visitorEvent(userId, '/api/tribe/decisions?kind=post&postId=tpo_1'));
const appeal = (userId: string, decisionId: string) =>
	appeals.POST(visitorEvent(userId, '/api/tribe/appeals', { decisionId, appeal: 'It was a joke' }));
const decide = (userId: string, type: string, overrides: object = {}) =>
	adminDecisions.POST(
		visitorEvent(userId, '/api/admin/tribe/decisions', {
			seed: SEED,
			target: POST_TARGET,
			type,
			explanation: 'Clearly a joke',
			...overrides,
		}),
	);
const notices = () => sendNotification.mock.calls.map(([{ userId, messageKey }]) => [userId, messageKey]);
const errorCode = async (response: Response) => (await response.json()).error.code;

describe('the reporting endpoints', () => {
	it('carry a post from three reports over the appeal back to visible', async () => {
		for (const reporter of REGULARS) expect((await fileReport(reporter)).status).toBe(200);
		expect(notices()).toEqual([[AUTHOR, 'notif_tribe_hidden']]);
		expect(sendNotification.mock.calls[0][0].actionUrl).toBe(`/patterns/comments${tribeHash(SEED)}`);

		const { data: notice } = await (await readNotice(AUTHOR)).json();
		expect(notice).toMatchObject({ type: 'hide', reason: 'spam', isAutomatic: true, appeal: 'available' });
		expect(REGULARS.some((reporter) => JSON.stringify(notice).includes(reporter))).toBe(false);

		expect((await appeal(AUTHOR, notice.decisionId)).status).toBe(204);
		const second = await appeal(AUTHOR, notice.decisionId);
		expect([second.status, await errorCode(second)]).toEqual([409, 'already_appealed']);

		expect((await decide(ADMIN, 'restore')).status).toBe(200);
		expect(notices().at(-1)).toEqual([AUTHOR, 'notif_tribe_restored']);
		expect((await readNotice(AUTHOR)).status).toBe(404);
		expect((await db.select().from(tribePost))[0]?.status).toBe('visible');
	});

	it('tell the reporter when the report was already there', async () => {
		expect(await (await fileReport('anna-reg')).json()).toEqual({ data: { alreadyReported: false } });
		expect(await (await fileReport('anna-reg')).json()).toEqual({ data: { alreadyReported: true } });
	});

	it('tell the administrators about the first child safety report at once, and hide nothing by it', async () => {
		await fileReport('anna-reg', { reason: 'child_safety' });
		await fileReport('bert-reg', { reason: 'child_safety' });
		expect(notices()).toEqual([[ADMIN, 'notif_tribe_child_safety']]);
		expect((await db.select().from(tribePost))[0]?.status).toBe('visible');
	});

	it('keep a report when its notice cannot be sent', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		sendNotification.mockRejectedValueOnce(new Error('offline'));
		expect((await fileReport('anna-reg', { reason: 'child_safety' })).status).toBe(200);
		expect(await db.select().from(tribeReport)).toHaveLength(1);
		expect(logged).toHaveBeenCalledOnce();
		logged.mockRestore();
	});

	it.each([
		['an unknown seed type', { seed: { type: 'planet', id: 'mars' } }, 400, 'unknown_seed_type'],
		['a seed type without reporting', { seed: { type: 'recipe', id: 'soup' } }, 403, 'action_not_enabled'],
		['a seed that is not there', { seed: { type: 'pattern', id: 'gone' } }, 404, 'seed_not_found'],
		['a post that is not there', { target: { kind: 'post', postId: 'tpo_99' } }, 404, 'content_not_found'],
	])('refuse a report about %s', async (_what, overrides, status, code) => {
		const refused = await fileReport('anna-reg', overrides);
		expect([refused.status, await errorCode(refused)]).toEqual([status, code]);
		expect(await db.select().from(tribeReport)).toHaveLength(0);
	});

	it('are closed to visitors without a session, and decisions to everyone but an administrator', async () => {
		expect((await fileReport(null)).status).toBe(401);
		expect((await decide('anna-reg', 'dismiss')).status).toBe(403);
		expect(await db.select().from(tribeDecision)).toHaveLength(0);
	});

	it('show the notice to nobody but the author', async () => {
		for (const reporter of REGULARS) await fileReport(reporter);
		expect((await readNotice('anna-reg')).status).toBe(404);
	});

	it('refuse a decision without an explanation', async () => {
		await fileReport('anna-reg');
		expect((await decide(ADMIN, 'dismiss', { explanation: '  ' })).status).toBe(400);
	});
});

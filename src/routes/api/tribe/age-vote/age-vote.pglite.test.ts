import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAuditLog } from '#lib/server/db/schema/admin/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeAgeVote, tribeDecision, tribeMember } from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { TRIBE_ACTIONS, type TribeAction } from '#lib/tribe/action.ts';
import type { AgeLevel, VotableAgeLevel } from '#lib/tribe/age.ts';

let testClient: PGlite;
const app = vi.hoisted(() => ({ actions: [] as readonly string[], authorAgeLevel: 0 }));

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('$app/env/private', async (original) => ({ ...(await original<object>()), ADMIN_USER_ID: 'moderator' }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
	rateLimitResponse: () => new Response(null, { status: 429 }),
}));
vi.mock('#lib/server/tribe/registered-seed-types.ts', async () => {
	const { createSeedTypes } = await import('#lib/server/tribe/seed-types.ts');
	return {
		registeredSeedTypes: createSeedTypes([
			{
				type: 'lore',
				get actions() {
					return app.actions as readonly TribeAction[];
				},
				describe: async (ids) =>
					new Map(
						ids
							.filter((id) => id !== 'unknown')
							.map((id) => [
								id,
								{ title: 'Secret title', href: '/x', authorId: null, authorAgeLevel: app.authorAgeLevel as AgeLevel },
							]),
					),
			},
		]),
	};
});

const { db } = await import('#lib/server/db/index.ts');
const { admitTribeReader, admittedSeedIds } = await import('#lib/server/tribe/age/index.ts');
const ageVoteRoute = await import('./+server.ts');
const undoRoute = await import('../../admin/tribe/age/+server.ts');

const SEED = { type: 'lore', id: 'fox-wedding' };
const LONG_AGO = new Date('2024-01-01T00:00:00Z');
const names = (prefix: string, length: number) =>
	Array.from({ length }, (_, n) => `${prefix}${String(n).padStart(2, '0')}`);
const ESTABLISHED = names('old-', 12);
const NEW_ACCOUNTS = names('new-', 39);

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	app.actions = ['age'];
	app.authorAgeLevel = 0;
	for (const table of [tribeDecision, tribeAgeVote, tribeMember, tribe, adminAuditLog, user]) await db.delete(table);
	await db
		.insert(user)
		.values([
			...[...ESTABLISHED, 'moderator'].map((id) => makeUser({ id, createdAt: LONG_AGO })),
			...NEW_ACCOUNTS.map((id) => makeUser({ id })),
		]);
});

async function call(handler: unknown, userId: string | null, body: unknown): Promise<Response> {
	const locals = {
		locale: 'en',
		clientIp: null,
		user: userId ? { id: userId, email: `${userId}@test.local` } : null,
		session: userId ? { id: `session-${userId}` } : null,
	};
	const request = new Request('http://localhost/', { method: 'POST', body: JSON.stringify(body) });
	return (handler as (event: object) => Promise<Response>)({ locals, request });
}

const vote = (userId: string | null, ageLevel: number, seed = SEED) =>
	call(ageVoteRoute.PUT, userId, { seed, ageLevel });
const undo = (userId: string, ageLevel: AgeLevel) =>
	call(undoRoute.POST, userId, { seed: SEED, ageLevel, explanation: 'A brigade voted' });

async function votesFrom(voters: readonly string[], ageLevel: VotableAgeLevel) {
	for (const voter of voters) expect((await vote(voter, ageLevel)).status).toBe(200);
}

async function communityAgeLevel(): Promise<AgeLevel | undefined> {
	const [opened] = await db.select().from(tribe);
	return opened?.communityAgeLevel;
}

const readerIsAdmitted = (viewerId: string | null) =>
	admitTribeReader({ seed: SEED, authorAgeLevel: app.authorAgeLevel as AgeLevel, viewerId }).then(
		() => true,
		(error: { kind: string }) => error.kind,
	);

describe('raising', () => {
	it('happens with the tenth established vote, is recorded, and withholds the tribe from an unproven reader', async () => {
		await votesFrom(ESTABLISHED.slice(0, 9), 18);
		expect(await communityAgeLevel()).toBe(0);
		expect(await readerIsAdmitted(null)).toBe(true);

		const tenth = await vote(ESTABLISHED[9], 18);
		expect(await tenth.json()).toEqual({ data: { communityAgeLevel: 18 } });
		expect(await db.select().from(tribeDecision)).toMatchObject([
			{ type: 'age_raise', ageLevel: 18, decidedByAttribution: 'system', decidedBy: null },
		]);
		expect(await readerIsAdmitted(null)).toBe('age_restricted');
		expect(await readerIsAdmitted(ESTABLISHED[0])).toBe('age_restricted');

		const refused = await vote(ESTABLISHED[10], 18);
		expect(refused.status).toBe(403);
		expect(await refused.text()).not.toContain('Secret title');
	});

	it('does not follow from thirty-nine new accounts, but from one established vote more', async () => {
		await votesFrom(NEW_ACCOUNTS, 18);
		expect(await communityAgeLevel()).toBe(0);
		await votesFrom([ESTABLISHED[0]], 18);
		expect(await communityAgeLevel()).toBe(18);
	});

	it('counts one vote per person, and none of a banned account', async () => {
		await votesFrom([...ESTABLISHED.slice(0, 9), ...Array(5).fill(ESTABLISHED[0])], 18);
		expect(await communityAgeLevel()).toBe(0);
		await db.update(user).set({ banned: true }).where(sql`${user.id} = ${ESTABLISHED[0]}`);
		await votesFrom([ESTABLISHED[9]], 18);
		expect(await communityAgeLevel()).toBe(0);
		expect(await db.select().from(tribe)).toMatchObject([{ memberCount: 10 }]);
	});
});

describe('lowering', () => {
	it('never follows from votes or their withdrawal', async () => {
		await votesFrom(ESTABLISHED.slice(0, 10), 16);
		expect(await communityAgeLevel()).toBe(16);
		await votesFrom(ESTABLISHED, 6);
		for (const voter of ESTABLISHED) {
			expect((await call(ageVoteRoute.DELETE, voter, { seed: SEED })).status).toBe(204);
		}
		expect(await db.select().from(tribeAgeVote)).toEqual([]);
		expect(await communityAgeLevel()).toBe(16);
	});

	it('leaves the level of the author in force', async () => {
		app.authorAgeLevel = 18;
		expect(await readerIsAdmitted(null)).toBe('age_restricted');
		expect((await vote(ESTABLISHED[0], 6)).status).toBe(403);
		expect(await db.select().from(tribe)).toEqual([]);
	});

	it('is a moderator’s decision, after which only new votes count', async () => {
		await votesFrom(ESTABLISHED.slice(0, 10), 16);
		expect((await undo(ESTABLISHED[0], 0)).status).toBe(403);
		expect((await undo('moderator', 16)).status).toBe(409);
		expect((await undo('moderator', 0)).status).toBe(204);
		expect(await communityAgeLevel()).toBe(0);
		expect(await db.select().from(tribeDecision).orderBy(tribeDecision.decidedAt)).toMatchObject([
			{ type: 'age_raise', ageLevel: 16 },
			{ type: 'age_undo', ageLevel: 0, decidedBy: 'moderator', explanation: 'A brigade voted' },
		]);
		expect(await db.select().from(adminAuditLog)).toMatchObject([{ action: 'tribe.age.undo', actorId: 'moderator' }]);

		await votesFrom(ESTABLISHED.slice(10), 16);
		expect(await communityAgeLevel()).toBe(0);
	});
});

describe('what the endpoint refuses', () => {
	it('a signed-out vote, an unknown seed and a seed type without the action, and stores nothing', async () => {
		expect((await vote(null, 18)).status).toBe(401);
		expect((await vote(ESTABLISHED[0], 18, { ...SEED, id: 'unknown' })).status).toBe(404);
		app.actions = TRIBE_ACTIONS.filter((action) => action !== 'age');
		expect((await vote(ESTABLISHED[0], 18)).status).toBe(403);
		expect((await call(ageVoteRoute.DELETE, ESTABLISHED[0], { seed: SEED })).status).toBe(204);
		expect(await db.select().from(tribe)).toEqual([]);
	});
});

describe('a list of seeds', () => {
	it('keeps those whose higher level the reader has reached', async () => {
		await votesFrom(ESTABLISHED.slice(0, 10), 18);
		const authorAgeLevels = new Map<string, AgeLevel>([
			[SEED.id, 0],
			['moon-rabbit', 12],
			['snow-woman', 18],
		]);
		const shown = await admittedSeedIds({ seedType: 'lore', authorAgeLevels, viewerId: null });
		expect([...shown]).toEqual(['moon-rabbit']);
	});
});

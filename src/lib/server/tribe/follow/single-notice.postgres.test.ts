import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import * as authSchema from '#lib/server/db/schema/auth/index.ts';
import * as tribeTables from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { type PostgresServer, startLocalPostgres } from '#lib/server/test/local-postgres.fixture.ts';
import { createSeedTypes } from '../seed-types.ts';

const schema = { ...authSchema, ...tribeTables };
const { tribe, tribeFollow, tribeMember } = tribeTables;
const connection = vi.hoisted(() => ({ db: undefined as unknown }));
const sendNotification = vi.hoisted(() => vi.fn());
vi.mock('#lib/server/db/index.ts', () => ({
	get db() {
		return connection.db;
	},
}));
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification }));

const { announceTribePost } = await import('./index.ts');

const SEED = { type: 'pattern', id: 'comments' };
const AUTHOR = 'author-1';
const FOLLOWERS = Array.from({ length: 30 }, (_, n) => `flw-${String(n).padStart(4, '0')}`);
const seedTypes = createSeedTypes([
	{
		type: 'pattern',
		actions: ['follow'],
		describe: async () => new Map([['comments', { title: 'C', href: '/c', authorId: null, authorAgeLevel: 0 }]]),
	},
]);

let postgres: PostgresServer<typeof schema>;
let db: DbHandle;

beforeAll(async () => {
	postgres = await startLocalPostgres(schema);
	db = postgres.db as unknown as DbHandle;
	connection.db = db;
	await db.execute(sql`CREATE SCHEMA personalization`);
	await db.execute(sql`CREATE TABLE personalization.user_preferences (user_id text PRIMARY KEY, locale text NOT NULL)`);
	await db.insert(user).values([AUTHOR, ...FOLLOWERS].map((id) => makeUser({ id })));
});

afterAll(async () => {
	await postgres?.close();
});

beforeEach(async () => {
	sendNotification.mockReset().mockResolvedValue({});
	for (const table of [tribeFollow, tribeMember, tribe]) await db.delete(table);
	await db.insert(tribe).values({ id: 'trb_1', seedType: SEED.type, seedId: SEED.id });
	await db.insert(tribeFollow).values(FOLLOWERS.map((userId) => ({ tribeId: 'trb_1', userId })));
});

const recipients = () => sendNotification.mock.calls.map(([notice]) => notice.userId).sort();

describe('posts announced at the same moment over several connections', () => {
	it('send every follower one notice between them', async () => {
		await Promise.all(Array.from({ length: 6 }, () => announceTribePost(SEED, AUTHOR, seedTypes)));
		expect(recipients()).toEqual(FOLLOWERS);
	});

	it('do not wait for a follower whose row another transaction holds, nor notify them twice', async () => {
		await db.transaction(async (tx) => {
			await tx.update(tribeFollow).set({ noticeSentAt: sql`now()` }).where(eq(tribeFollow.userId, FOLLOWERS[0]));
			await announceTribePost(SEED, AUTHOR, seedTypes);
		});
		await announceTribePost(SEED, AUTHOR, seedTypes);
		expect(recipients()).toEqual(FOLLOWERS.slice(1));
	});

	it('would notify a follower several times if each post looked before it wrote', async () => {
		const lookThenWrite = async () => {
			const waiting = await db.select().from(tribeFollow).where(sql`${tribeFollow.noticeSentAt} IS NULL`);
			await db.update(tribeFollow).set({ noticeSentAt: sql`now()` });
			return waiting.length;
		};
		const claimed = await Promise.all(Array.from({ length: 6 }, lookThenWrite));
		expect(claimed.reduce((total, count) => total + count, 0)).toBeGreaterThan(FOLLOWERS.length);
	});
});

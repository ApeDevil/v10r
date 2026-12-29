import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import * as authSchema from '#lib/server/db/schema/auth/index.ts';
import * as tribeTables from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { type PostgresServer, startLocalPostgres } from '#lib/server/test/local-postgres.fixture.ts';

const schema = { ...authSchema, ...tribeTables };
const { tribe, tribeAgeVote, tribeDecision } = tribeTables;
const connection = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('#lib/server/db/index.ts', () => ({
	get db() {
		return connection.db;
	},
}));
const { castAgeVote } = await import('./age-votes.ts');

const SEED = { type: 'pattern', id: 'comments' };
const VOTERS = Array.from({ length: 10 }, (_, n) => `voter-${n}`);

let postgres: PostgresServer<typeof schema>;

beforeAll(async () => {
	postgres = await startLocalPostgres(schema);
	connection.db = postgres.db;
	await postgres.db
		.insert(user)
		.values(VOTERS.map((id) => makeUser({ id, createdAt: new Date('2024-01-01T00:00:00Z') })));
});

afterAll(async () => {
	await postgres?.close();
});

it('ten people who vote at the same moment raise the level once, and no vote is missed', async () => {
	for (let round = 0; round < 5; round++) {
		await postgres.db.execute(sql`TRUNCATE tribe.tribe CASCADE`);
		await Promise.all(VOTERS.map((voterId) => castAgeVote({ seed: SEED, ageLevel: 18, voterId })));
		expect(await postgres.db.select().from(tribe)).toMatchObject([{ communityAgeLevel: 18, memberCount: 10 }]);
		expect(await postgres.db.select().from(tribeAgeVote)).toHaveLength(10);
		expect(await postgres.db.select().from(tribeDecision)).toHaveLength(1);
	}
});

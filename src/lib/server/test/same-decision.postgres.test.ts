import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { adminAuditLog, adminSchema } from '#lib/server/db/schema/admin/audit-log.ts';
import { authSchema, session, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { actorAttributionEnum } from '#lib/server/db/schema/auth/actor-attribution.ts';
import { grant, grantKindEnum } from '#lib/server/db/schema/auth/grant.ts';
import { startLocalPostgres } from './local-postgres.fixture';

const postgres = await startLocalPostgres({
	authSchema,
	user,
	session,
	grant,
	grantKindEnum,
	actorAttributionEnum,
	adminSchema,
	adminAuditLog,
});
const db = postgres.db as unknown as DbHandle;
vi.doMock('#lib/server/db/index.ts', () => ({ db }));

const { AROUND_THE_REVOCATION, decisionsAroundOneRevocation, ENTRY_TABLE, publishing } = await import(
	'./same-decision.fixture'
);
await postgres.db.$client.query(ENTRY_TABLE);
const adapters = await import('./same-decision.adapter');
const example = publishing(db, await import('#lib/server/auth/grants.ts'));
const { decide, requestBegun } = example;
const formAction = adapters.formAction(example.publishEntry);
const apiEndpoint = adapters.apiEndpoint(example.publishEntry);

const untilWaiting = (count: number) =>
	expect
		.poll(async () =>
			rowsOf(await db.execute(sql`SELECT 1 FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0`)),
		)
		.toHaveLength(count);

/** Asks both entry points while the revocation is written but not yet decided. */
async function askWhileBeingRevoked(end: 'commit' | 'roll back') {
	const locals = await requestBegun();
	const undone = new Error('revocation rolled back');
	let answers: ReturnType<typeof decide>[] = [];
	const revocation = db.transaction(async (tx) => {
		await tx
			.update(grant)
			.set({ revokedAt: new Date(), revokedBy: 'operator-1', revokedByAttribution: 'known' })
			.where(eq(grant.userId, 'author-1'));
		answers = [decide(formAction, locals), decide(apiEndpoint, locals)];
		await untilWaiting(2);
		if (end === 'roll back') throw undone;
	});
	if (end === 'roll back') await expect(revocation).rejects.toBe(undone);
	else await revocation;
	return Promise.all(answers);
}

beforeEach(() => example.startWithTheRight());
afterAll(() => postgres.close());

describe('one revocation, asked at two entry points on separate connections', () => {
	it('gets the same decisions as on one connection', async () => {
		expect(await decisionsAroundOneRevocation(example, [formAction, apiEndpoint])).toEqual([
			AROUND_THE_REVOCATION,
			AROUND_THE_REVOCATION,
		]);
	});

	it.each([
		['refuses at both when the revocation they waited for commits', 'commit', 'begun before it, decided after it'],
		['allows at both when the revocation they waited for is rolled back', 'roll back', 'before it'],
	] as const)('%s', async (_what, end, expected) => {
		const decision = AROUND_THE_REVOCATION[expected];
		expect(await askWhileBeingRevoked(end)).toEqual([decision, decision]);
	});
});

/**
 * The job-run claim (S-7) on real Postgres rows (PGlite): two starts of the same job never run
 * side by side, the claim is released after the run, and a lapsed claim is taken over.
 */
import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vitest';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/platform/index.ts', () => ({ deferAfterResponse: () => {} }));

const gate = { release: () => {}, runs: 0 };
vi.mock('./index', () => ({
	jobs: {
		'slow-job': {
			cadence: 'daily',
			execute: async () => {
				gate.runs++;
				await new Promise<void>((resolve) => {
					gate.release = resolve;
				});
				return 1;
			},
		},
	},
}));

const { runJob, JOB_CLAIM_RENEW_MS } = await import('./runner');
const { db } = await import('#lib/server/db/index.ts');
const { jobClaim } = await import('#lib/server/db/schema/jobs/index.ts');

afterAll(async () => {
	await testClient?.close();
});

describe('job-run claim', () => {
	it('a second start while the first runs is skipped; the claim is released afterwards', async () => {
		const first = runJob('slow-job', 'cron');
		await vi.waitFor(() => expect(gate.runs).toBe(1));
		expect((await runJob('slow-job', 'manual')).status).toBe('skipped');
		gate.release();
		expect((await first).status).toBe('success');
		expect(await db.select().from(jobClaim)).toEqual([]);
		expect(gate.runs).toBe(1);
	});

	it('a claim whose lease lapsed (a dead run) is taken over', async () => {
		await db.insert(jobClaim).values({
			jobSlug: 'slow-job',
			claimToken: 'dead-run',
			leaseUntil: sql`now() - interval '1 second'`,
		});
		const run = runJob('slow-job', 'scheduler');
		await vi.waitFor(() => expect(gate.runs).toBe(2));
		gate.release();
		expect((await run).status).toBe('success');
	});

	it('a live claim held by another run is respected', async () => {
		await db.insert(jobClaim).values({
			jobSlug: 'slow-job',
			claimToken: 'live-run',
			leaseUntil: sql`now() + interval '5 minutes'`,
		});
		expect((await runJob('slow-job', 'cron')).status).toBe('skipped');
		expect(gate.runs).toBe(2);
	});

	it('a run that outlives one lease keeps its claim by renewing it', async () => {
		await db.delete(jobClaim);
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		try {
			const runsBefore = gate.runs;
			const run = runJob('slow-job', 'scheduler');
			await vi.waitFor(() => expect(gate.runs).toBe(runsBefore + 1));
			// Pretend the lease is about to lapse, then let one renewal fire.
			await db.update(jobClaim).set({ leaseUntil: sql`now() + interval '1 second'` });
			vi.advanceTimersByTime(JOB_CLAIM_RENEW_MS);
			await vi.waitFor(async () => {
				const [claim] = await db
					.select({ live: sql<boolean>`${jobClaim.leaseUntil} > now() + interval '10 minutes'` })
					.from(jobClaim);
				expect(claim?.live).toBe(true);
			});
			expect((await runJob('slow-job', 'manual')).status).toBe('skipped');
			gate.release();
			expect((await run).status).toBe('success');
		} finally {
			vi.useRealTimers();
		}
	});
});

import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/platform/index.ts', () => ({ deferAfterResponse: () => {} }));
vi.mock('#lib/server/abuse/index.ts', () => ({ normalizeIpKey: () => 'test' }));
vi.mock('#lib/server/http/cron-guard.ts', () => ({ guardCronRequest: async () => null }));
vi.mock('$app/env/private', () => ({ CRON_SECRET: 'test' }));

const { events, barriers, registry } = vi.hoisted(() => {
	const events: string[] = [];
	const barriers = new Map<string, Promise<void>>();
	const execute = (slug: string) => async () => {
		events.push(`${slug} starts`);
		await barriers.get(slug);
		events.push(`${slug} ends`);
		return 1;
	};
	const registry = {
		producer: { execute: execute('producer'), cadence: 'daily' },
		dependent: { execute: execute('dependent'), cadence: 'daily', runsAfter: ['producer'] },
		independent: { execute: execute('independent'), cadence: 'daily' },
	};
	return { events, barriers, registry };
});
vi.mock('./index', () => ({ jobs: registry, jobsDueOn: () => Object.keys(registry) }));

const { runJob } = await import('./runner');
const { GET } = await import('../../../routes/api/cron/due/+server');
const { db } = await import('#lib/server/db/index.ts');
const { jobClaim } = await import('#lib/server/db/schema/jobs/index.ts');

interface SweepReport {
	failed: number;
	results: { slug: string; status: string; waitingFor?: string[] }[];
}

async function sweep(): Promise<SweepReport> {
	const response = await GET({ request: new Request('http://test/api/cron/due'), locals: {} } as never);
	return (await response.json()).data;
}

const outcomes = (report: SweepReport) => Object.fromEntries(report.results.map((run) => [run.slug, run.status]));

function holdJob(slug: string) {
	const { promise, resolve, reject } = Promise.withResolvers<void>();
	barriers.set(slug, promise);
	return { finish: resolve, fail: () => reject(new Error('producer broke')) };
}

const reached = (event: string) => vi.waitFor(() => expect(events).toContain(event));

beforeEach(async () => {
	events.length = 0;
	barriers.clear();
	await db.delete(jobClaim);
});

afterAll(async () => {
	await testClient?.close();
});

describe('overlapping sweeps', () => {
	it('hold a dependent job back until the other sweep finished its producer, and still run the independent one', async () => {
		const producer = holdJob('producer');
		const first = sweep();
		await reached('producer starts');

		const second = await sweep();
		expect(outcomes(second)).toEqual({ producer: 'skipped', dependent: 'skipped', independent: 'success' });
		expect(second.results.find((run) => run.slug === 'dependent')?.waitingFor).toEqual(['producer']);
		expect(events).toEqual(['producer starts', 'independent starts', 'independent ends']);

		producer.finish();
		expect(outcomes(await first)).toEqual({ producer: 'success', dependent: 'success', independent: 'success' });
		expect(events.indexOf('dependent starts')).toBeGreaterThan(events.indexOf('producer ends'));
		expect(events.filter((event) => event === 'dependent starts')).toHaveLength(1);
		expect(await db.select().from(jobClaim)).toEqual([]);
	});

	it('let the dependent job run after its producer failed', async () => {
		const producer = holdJob('producer');
		const first = sweep();
		await reached('producer starts');
		const second = await sweep();
		expect(outcomes(second).dependent).toBe('skipped');

		producer.fail();
		const report = await first;
		expect(outcomes(report)).toEqual({ producer: 'failure', dependent: 'success', independent: 'success' });
		expect(report.failed).toBe(1);

		barriers.clear();
		expect(outcomes(await sweep())).toEqual({ producer: 'success', dependent: 'success', independent: 'success' });
	});
});

describe('a dependent job started on its own', () => {
	const claimProducer = (lease: string) =>
		db.insert(jobClaim).values({
			jobSlug: 'producer',
			claimToken: 'other-run',
			leaseUntil: sql`now() + ${lease}::interval`,
		});

	it('waits for a live producer run and leaves no claim behind', async () => {
		await claimProducer('5 minutes');
		expect(await runJob('dependent', 'manual')).toMatchObject({ status: 'skipped', waitingFor: ['producer'] });
		expect(events).toEqual([]);
		expect(await db.select({ slug: jobClaim.jobSlug }).from(jobClaim)).toEqual([{ slug: 'producer' }]);
	});

	it('runs once the lease of a producer that died has lapsed', async () => {
		await claimProducer('-1 second');
		expect((await runJob('dependent', 'manual')).status).toBe('success');
	});

	it('names no producer when it is only held by its own earlier run', async () => {
		const dependent = holdJob('dependent');
		const running = runJob('dependent', 'cron');
		await reached('dependent starts');
		expect((await runJob('dependent', 'manual')).waitingFor).toBeUndefined();
		dependent.finish();
		expect((await running).status).toBe('success');
	});
});

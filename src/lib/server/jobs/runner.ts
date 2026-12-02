import { randomUUID } from 'node:crypto';
import { and, eq, lt, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { jobClaim, jobExecution } from '#lib/server/db/schema/jobs/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { deferAfterResponse } from '#lib/server/platform/index.ts';
import { jobs } from './index';

export type TriggerType = 'cron' | 'scheduler' | 'manual';

export interface JobResult {
	slug: string;
	/** `skipped`: another run of the job held its claim; nothing ran and no `job_execution` row is written. */
	status: 'success' | 'failure' | 'skipped';
	durationMs: number;
	resultCount: number | null;
	errorMessage: string | null;
}

/**
 * How long a claim excludes another run without renewal. Exclusivity is bounded by this lease
 * and by the execution ceiling of the process that holds it:
 * - a serverless run (the cron routes, the admin "run now" action) is stopped by its route's
 *   `maxDuration` (60 s; Vercel's platform maximum is 800 s), far inside the lease;
 * - a run on a persistent platform has no such ceiling, so the holder renews the lease while it
 *   is alive (`JOB_CLAIM_RENEW_MS`). A run that dies stops renewing and its claim lapses.
 * A claim is therefore never taken from a live run, and never held longer than one lease past
 * its holder's end.
 */
export const JOB_CLAIM_LEASE_MS = 15 * 60_000;

/** How often a live run renews its claim: a third of the lease, so two renewals can fail. */
export const JOB_CLAIM_RENEW_MS = JOB_CLAIM_LEASE_MS / 3;

/** Claim the job, or null when another run holds a live claim. Free or lapsed claims are taken. */
async function claimJob(slug: string): Promise<string | null> {
	const token = randomUUID();
	const leaseUntil = sql`now() + make_interval(secs => ${JOB_CLAIM_LEASE_MS / 1000})`;
	const [row] = await db
		.insert(jobClaim)
		.values({ jobSlug: slug, claimToken: token, leaseUntil })
		.onConflictDoUpdate({
			target: jobClaim.jobSlug,
			set: { claimToken: token, claimedAt: sql`now()`, leaseUntil },
			setWhere: lt(jobClaim.leaseUntil, sql`now()`),
		})
		.returning({ token: jobClaim.claimToken });
	return row?.token === token ? token : null;
}

/** Extend a held claim by one lease, on the database clock. Only the holder's token renews it. */
async function renewJob(slug: string, token: string): Promise<void> {
	await db
		.update(jobClaim)
		.set({ leaseUntil: sql`now() + make_interval(secs => ${JOB_CLAIM_LEASE_MS / 1000})` })
		.where(and(eq(jobClaim.jobSlug, slug), eq(jobClaim.claimToken, token)));
}

async function releaseJob(slug: string, token: string): Promise<void> {
	await db.delete(jobClaim).where(and(eq(jobClaim.jobSlug, slug), eq(jobClaim.claimToken, token)));
}

export async function runJob(slug: string, trigger: TriggerType): Promise<JobResult> {
	const job = jobs[slug];
	if (!job) {
		return { slug, status: 'failure', durationMs: 0, resultCount: null, errorMessage: `Unknown job: ${slug}` };
	}
	const token = await claimJob(slug);
	// A skipped start ran nothing: it is answered as `skipped` and never written to the run log.
	if (!token) return { slug, status: 'skipped', durationMs: 0, resultCount: null, errorMessage: null };
	const renewal = setInterval(() => {
		renewJob(slug, token).catch((err) => console.error(`[jobs] ${slug} claim renewal failed`, describeFailure(err)));
	}, JOB_CLAIM_RENEW_MS);
	renewal.unref?.();
	try {
		return await runClaimed(slug, job, trigger);
	} finally {
		clearInterval(renewal);
		await releaseJob(slug, token).catch(() => {});
	}
}

async function runClaimed(slug: string, job: (typeof jobs)[string], trigger: TriggerType): Promise<JobResult> {
	const startedAt = new Date();
	const t0 = performance.now();
	let status: 'success' | 'failure' = 'success';
	let resultCount: number | null = null;
	let errorMessage: string | null = null;

	try {
		resultCount = await job.execute();
	} catch (err) {
		status = 'failure';
		// Persisted in the run log: the failure's safe diagnostic, never its text.
		errorMessage = describeFailure(err);
	}

	const durationMs = Math.round(performance.now() - t0);
	const finishedAt = new Date();

	// Deferred: monitoring failure never masks job outcome, and a FAILED run is
	// exactly the row most likely to be lost if the instance freezes at response
	// time. The survival and error rules live in `deferAfterResponse`.
	deferAfterResponse(`jobs:run-log:${slug}`, () =>
		db
			.insert(jobExecution)
			.values({ jobSlug: slug, status, trigger, startedAt, finishedAt, durationMs, resultCount, errorMessage }),
	);

	return { slug, status, durationMs, resultCount, errorMessage };
}

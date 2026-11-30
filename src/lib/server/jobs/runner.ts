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
	/** `skipped`: another run of the job held its claim; nothing ran and no run is logged. */
	status: 'success' | 'failure' | 'skipped';
	durationMs: number;
	resultCount: number | null;
	errorMessage: string | null;
}

/**
 * How long a claim excludes another run. Above every route's declared ceiling (the sweep's
 * 300 s on Pro), so a live run is never overlapped; a dead run's claim lapses on its own.
 */
export const JOB_CLAIM_LEASE_MS = 15 * 60_000;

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

async function releaseJob(slug: string, token: string): Promise<void> {
	await db.delete(jobClaim).where(and(eq(jobClaim.jobSlug, slug), eq(jobClaim.claimToken, token)));
}

export async function runJob(slug: string, trigger: TriggerType): Promise<JobResult> {
	const job = jobs[slug];
	if (!job) {
		return { slug, status: 'failure', durationMs: 0, resultCount: null, errorMessage: `Unknown job: ${slug}` };
	}
	const token = await claimJob(slug);
	if (!token) return { slug, status: 'skipped', durationMs: 0, resultCount: null, errorMessage: null };
	try {
		return await runClaimed(slug, job, trigger);
	} finally {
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

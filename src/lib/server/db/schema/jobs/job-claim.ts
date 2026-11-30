/**
 * JOB CLAIM — at most one run of a job at a time (S-7).
 *
 * The scheduler, `/api/cron/[job]`, the due-jobs sweep and the manual trigger can all start the
 * same job. A run first claims its slug here; a second start while the claim's lease holds is
 * skipped, never run beside it. The lease is read and written on the database clock; a run that
 * died leaves a claim the next start may take once the lease lapsed. A row exists only while a
 * run holds (or abandoned) its claim; the completed run's record is `job_execution`.
 */
import { text, timestamp } from 'drizzle-orm/pg-core';
import { jobsSchema } from './job-execution';

export const jobClaim = jobsSchema.table('job_claim', {
	/** Job slug from the registry; one claim per job. */
	jobSlug: text('job_slug').primaryKey(),
	/** Which run holds the claim; only it may release. */
	claimToken: text('claim_token').notNull(),
	claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
	/** Until when the claim excludes another run (database clock). */
	leaseUntil: timestamp('lease_until', { withTimezone: true }).notNull(),
});

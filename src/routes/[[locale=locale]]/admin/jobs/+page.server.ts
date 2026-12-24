import { fail } from '@sveltejs/kit';
import { count, desc, eq, max, sql } from 'drizzle-orm';
import { getAuditContext, recordAuditEvent } from '#lib/server/admin/index.ts';
import { db } from '#lib/server/db/index.ts';
import { jobExecution } from '#lib/server/db/schema/jobs/index.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { readPage } from '#lib/server/http/pagination.ts';
import { jobs } from '#lib/server/jobs/index.ts';
import { runJob } from '#lib/server/jobs/runner.ts';
import type { Actions, PageServerLoad } from './$types';

const PAGE_SIZE = 25;

export const load: PageServerLoad = async ({ url, locals }) => {
	requireAdmin(locals);
	const page = readPage(url);
	const jobFilter = url.searchParams.get('job') || 'all';
	const offset = (page - 1) * PAGE_SIZE;

	const registeredJobs = Object.keys(jobs);

	const statsQuery = db
		.select({
			jobSlug: jobExecution.jobSlug,
			totalRuns: count(),
			lastRun: max(jobExecution.startedAt),
			lastStatus: sql<string>`(
				SELECT ${jobExecution.status} FROM jobs.job_execution je2
				WHERE je2.job_slug = ${jobExecution.jobSlug}
				ORDER BY je2.started_at DESC LIMIT 1
			)`,
			lastDuration: sql<number>`(
				SELECT ${jobExecution.durationMs} FROM jobs.job_execution je2
				WHERE je2.job_slug = ${jobExecution.jobSlug}
				ORDER BY je2.started_at DESC LIMIT 1
			)`,
			lastResultCount: sql<number | null>`(
				SELECT ${jobExecution.resultCount} FROM jobs.job_execution je2
				WHERE je2.job_slug = ${jobExecution.jobSlug}
				ORDER BY je2.started_at DESC LIMIT 1
			)`,
		})
		.from(jobExecution)
		.groupBy(jobExecution.jobSlug);

	const historyBase =
		jobFilter !== 'all'
			? db.select().from(jobExecution).where(eq(jobExecution.jobSlug, jobFilter))
			: db.select().from(jobExecution);

	const [stats, history, totalResult] = await Promise.all([
		statsQuery,
		historyBase.orderBy(desc(jobExecution.startedAt)).limit(PAGE_SIZE).offset(offset),
		jobFilter !== 'all'
			? db.select({ total: count() }).from(jobExecution).where(eq(jobExecution.jobSlug, jobFilter))
			: db.select({ total: count() }).from(jobExecution),
	]);

	const total = totalResult[0]?.total ?? 0;

	return {
		title: 'Jobs',
		registeredJobs,
		stats,
		history: history.map((h) => ({
			...h,
			startedAt: h.startedAt.toISOString(),
			finishedAt: h.finishedAt.toISOString(),
		})),
		page,
		totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
		jobFilter,
	};
};

export const actions: Actions = {
	trigger: async (event) => {
		requireAdmin(event.locals);
		const formData = await event.request.formData();
		const slug = formData.get('slug');

		if (typeof slug !== 'string' || !jobs[slug]) {
			return fail(400, { message: `Unknown job: ${slug}` });
		}

		const result = await runJob(slug, 'manual');

		const ctx = getAuditContext(event.locals.user, event.getClientAddress());
		await recordAuditEvent({
			...ctx,
			action: 'job.trigger',
			targetType: 'job',
			targetId: slug,
			detail: { status: result.status, durationMs: result.durationMs, resultCount: result.resultCount },
		});

		if (result.status === 'failure') {
			return fail(500, { message: result.errorMessage || 'Job failed.' });
		}
		// Another run holds the job's claim or a producer's: nothing ran, so this is not reported as a success.
		if (result.status === 'skipped') {
			const reason = result.waitingFor ? `waits for ${result.waitingFor.join(', ')}` : 'is already running';
			return fail(409, { message: `${slug} ${reason}; this start was skipped.` });
		}

		return {
			success: true,
			message: `${slug}: ${result.status} (${result.durationMs}ms, ${result.resultCount ?? 0} affected)`,
		};
	},
};

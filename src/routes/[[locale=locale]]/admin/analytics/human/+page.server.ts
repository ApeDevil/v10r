import { desc, eq } from 'drizzle-orm';
import * as m from '#lib/paraglide/messages.js';
import { parseAnalyticsRange } from '#lib/server/admin/index.ts';
import { compareMeasures, measureWindow } from '#lib/server/analytics/index.ts';
import {
	getAudienceBreakdown,
	getCommandUsage,
	getConsentSplit,
	getFrictionSignals,
	getOverviewMetrics,
	getRollupFreshness,
	getTopPages,
	getTrafficComposition,
	getTrafficTrend,
	getUserLaneStats,
} from '#lib/server/db/analytics/aggregations.ts';
import { getMeasureInputs } from '#lib/server/db/analytics/measure-inputs.ts';
import { getRecentEvents } from '#lib/server/db/analytics/queries.ts';
import { db } from '#lib/server/db/index.ts';
import { jobExecution } from '#lib/server/db/schema/jobs/index.ts';
import { safeDeferPromise } from '#lib/server/http/defer.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import { hasActivePairedSession } from '#lib/server/pairing/index.ts';
import type { PageServerLoad } from './$types';
import { describeMeasureComparison, unreadableMeasureComparison } from './measure-copy';

async function getLastCleanupStatus(): Promise<{
	startedAt: Date | null;
	status: 'success' | 'failure' | null;
	resultCount: number | null;
}> {
	const rows = await db
		.select({
			startedAt: jobExecution.startedAt,
			status: jobExecution.status,
			resultCount: jobExecution.resultCount,
		})
		.from(jobExecution)
		.where(eq(jobExecution.jobSlug, 'analytics-cleanup'))
		.orderBy(desc(jobExecution.startedAt))
		.limit(1);

	const row = rows[0];
	if (!row) return { startedAt: null, status: null, resultCount: null };
	return { startedAt: row.startedAt, status: row.status, resultCount: row.resultCount };
}

export const load: PageServerLoad = async ({ url, locals }) => {
	const { user } = requireAdmin(locals);

	const { range, days } = parseAnalyticsRange(url);
	const comparisonWindow = measureWindow(days, Date.now());

	const [overview, consentSplit, lastCleanup, rollupLatestDate, recentEvents, pairedActive] = await Promise.all([
		getOverviewMetrics(days),
		getConsentSplit(days),
		getLastCleanupStatus(),
		getRollupFreshness(),
		getRecentEvents({ adminUserId: user.id, sinceId: 0, filter: 'all', limit: 50 }),
		hasActivePairedSession(user.id),
	]);

	// Engagement metrics (avg duration, bounce rate) and the top-pages table come
	// from the rollup. Yesterday is the newest day the job can ever have computed,
	// so anything older than that means runs are being missed.
	const yesterday = new Date();
	yesterday.setDate(yesterday.getDate() - 1);
	const rollupStale = rollupLatestDate === null || rollupLatestDate < yesterday.toISOString().slice(0, 10);

	return {
		title: 'Analytics',
		range,
		overview,
		consentSplit,
		lastCleanup,
		rollupLatestDate,
		rollupStale,
		recentEvents,
		pairedActive,
		meaning: {
			confirmed: m.admin_analytics_composition_confirmed_def(),
			bots: m.admin_analytics_composition_bots_def(),
			vercel: m.admin_analytics_composition_vercel_note(),
		},
		composition: safeDeferPromise(getTrafficComposition(days), {
			confirmed: { pageviews: 0, visitors: 0 },
			renderedRequests: 0,
			unconfirmed: { pageviews: 0, visitors: 0, byIpClass: { datacenter: 0, icloudRelay: 0, unclassified: 0 } },
			bots: { hits: 0, aiMediatedHits: 0, byCategory: [] },
		}),
		trend: safeDeferPromise(getTrafficTrend(days), []),
		topPages: safeDeferPromise(getTopPages(days, 10), []),
		audience: safeDeferPromise(getAudienceBreakdown(days), {
			countries: [],
			devices: [],
			browsers: [],
			totalVisitors: 0,
			locatedVisitors: 0,
			classifiedVisitors: 0,
		}),
		friction: safeDeferPromise(getFrictionSignals(days, 12), []),
		userLane: safeDeferPromise(getUserLaneStats(days), { activeUsers: 0, events: 0, topRoutes: [] }),
		commands: safeDeferPromise(getCommandUsage(days, 20), []),
		measures: safeDeferPromise(
			getMeasureInputs(comparisonWindow.from).then((inputs) =>
				describeMeasureComparison(compareMeasures(comparisonWindow, inputs)),
			),
			unreadableMeasureComparison(),
		),
	};
};

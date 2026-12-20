import { parseAnalyticsRange } from '#lib/server/admin/index.ts';
import { insightsScope, readCensusDays, summarizeCensus, wavesOn } from '#lib/server/crawler-census/index.ts';
import { getBotHitWeeks } from '#lib/server/db/analytics/bot-queries.ts';
import { safeDeferPromise } from '#lib/server/http/defer.ts';
import { requireAdmin } from '#lib/server/http/guards.ts';
import type { PageServerLoad } from './$types';
import { crawlerCensusCopy } from './page-copy.ts';

const DAY_MS = 86_400_000;

export const load: PageServerLoad = async ({ url, locals }) => {
	requireAdmin(locals);
	const { range, days } = parseAnalyticsRange(url);
	const copy = crawlerCensusCopy(locals.locale);
	const summary = summarizeCensus(await readCensusDays(new Date(Date.now() - days * DAY_MS)));
	const latest = summary.latest;

	return {
		title: copy.words.title,
		range,
		copy,
		configured: insightsScope() !== null,
		days: summary.days.map((line) => ({ ...line, waves: wavesOn(line.day).map((id) => copy.waves[id]) })),
		sampled: Object.entries(copy.sampled).map(([key, label]) => ({ key, label, rows: summary.sampled[key] ?? [] })),
		counted: Object.entries(copy.counted).map(([key, label]) => ({ key, label, rows: summary.topLists[key] ?? [] })),
		latest: latest
			? {
					day: latest.day,
					window: `${latest.windowStart.toISOString().slice(0, 16)}Z → ${latest.windowEnd.toISOString().slice(0, 16)}Z`,
					calls: latest.health.calls,
					hours: `${latest.health.fullHours}/${latest.health.hours}`,
					sources: Object.entries(latest.health.sources).map(([source, state]) => ({
						source,
						state,
						label: copy.words[state],
					})),
					failures: latest.health.failures,
				}
			: null,
		history: safeDeferPromise(getBotHitWeeks(), []),
	};
};

import {
	insightsScope,
	pruneCensus,
	readInsights,
	storeCensus,
	takeCrawlerCensus,
} from '#lib/server/crawler-census/index.ts';
import { retentionCutoff } from '#lib/server/retention/index.ts';

export async function takeDailyCrawlerCensus(): Promise<number> {
	const scope = insightsScope();
	if (!scope)
		throw new Error('crawler census not configured: CRAWLER_CENSUS_TOKEN, CRAWLER_CENSUS_TEAM_ID, VERCEL_PROJECT_ID');
	const taking = await takeCrawlerCensus(readInsights, scope);
	await storeCensus(taking);
	await pruneCensus(retentionCutoff('crawler-census'));
	const unread = Object.entries(taking.health.sources).filter(([, state]) => state !== 'read');
	if (unread.length === Object.keys(taking.health.sources).length) {
		throw new Error(`crawler census read nothing — ${taking.health.failures.join('; ')}`);
	}
	return taking.fold.records;
}

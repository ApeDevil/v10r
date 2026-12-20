import { desc, gte, lt } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { type CrawlerCensusRow, crawlerCensus } from '#lib/server/db/schema/analytics/crawler-census.ts';
import type { CensusTaking } from './census-take';

export async function storeCensus(taking: CensusTaking): Promise<void> {
	const row = {
		day: taking.day,
		windowStart: taking.windowStart,
		windowEnd: taking.windowEnd,
		requests: taking.requests,
		fold: taking.fold,
		topLists: taking.topLists,
		health: taking.health,
		takenAt: new Date(),
	};
	await db.insert(crawlerCensus).values(row).onConflictDoUpdate({ target: crawlerCensus.day, set: row });
}

export async function pruneCensus(before: Date): Promise<number> {
	const removed = await db
		.delete(crawlerCensus)
		.where(lt(crawlerCensus.day, before.toISOString().slice(0, 10)))
		.returning({ id: crawlerCensus.id });
	return removed.length;
}

export async function readCensusDays(since: Date): Promise<CrawlerCensusRow[]> {
	return db
		.select()
		.from(crawlerCensus)
		.where(gte(crawlerCensus.day, since.toISOString().slice(0, 10)))
		.orderBy(desc(crawlerCensus.day));
}

import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { type PageRequestCountInsert, pageRequestCounts } from '#lib/server/db/schema/analytics/page-request-counts.ts';

/** Adds each row's requests to its (day, route, country) counter. Rows must carry distinct keys. */
export async function addPageRequestCounts(rows: PageRequestCountInsert[]): Promise<number> {
	if (rows.length === 0) return 0;
	await db
		.insert(pageRequestCounts)
		.values(rows)
		.onConflictDoUpdate({
			target: [pageRequestCounts.day, pageRequestCounts.route, pageRequestCounts.country],
			set: { requests: sql`${pageRequestCounts.requests} + excluded.requests` },
		});
	return rows.length;
}

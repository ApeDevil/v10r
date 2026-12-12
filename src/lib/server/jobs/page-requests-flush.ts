/**
 * Move buffered rendered page-request counts from Redis into `analytics.page_request_counts`.
 * Runs beside `bot-hits-flush`, before the rollup and the retention sweeps; the admin
 * performance page drains the same buffer on view. Returns the number of entries flushed.
 */

import { flushPageRequests } from '#lib/server/analytics/index.ts';

export async function pageRequestsFlush(): Promise<number> {
	return flushPageRequests();
}

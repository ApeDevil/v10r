import { LEGAL_PAGE_HEADERS, siteOperator } from '#lib/server/legal/index.ts';
import type { PageServerLoad } from './$types';

/**
 * IMPRESSUM — § 5 DDG / § 18 Abs. 2 MStV provider identification.
 *
 * A file in every language; its `X-Robots-Tag` is a real response header, sent by the routing
 * table (#lib/server/legal/legal-page-headers.ts).
 *
 * ## Deliberately NOT rate limited
 *
 * Every other public write path in this app sits behind `createLimiter`. This
 * one must not. `createLimiter` fails CLOSED — no Redis in production, or a
 * hard Upstash error at runtime, and it returns 429 for everything. On any
 * other route that is a correct trade. Here it would turn an Upstash blip into
 * a breach of § 5 DDG "ständig verfügbar", which is the one property this page
 * exists to have. A limiter that can 429 the legally mandated page is worse
 * than the scraping it would prevent — and scrapers fetch it once anyway, so
 * the limiter never sees the traffic pattern it is built to catch.
 *
 * Scraper defence lives where it actually works: `robots.txt` blocks the AI
 * crawlers from fetching at all, and the headers below keep the address out of
 * search indexes and snippets.
 */
export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders(LEGAL_PAGE_HEADERS);

	return { operator: siteOperator };
};

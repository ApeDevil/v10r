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
 * A limiter can answer 429, and § 5 DDG requires this page to be "ständig verfügbar".
 *
 * Scraper defence lives where it actually works: `robots.txt` blocks the AI
 * crawlers from fetching at all, and the headers below keep the address out of
 * search indexes and snippets.
 */
export const load: PageServerLoad = async ({ setHeaders }) => {
	setHeaders(LEGAL_PAGE_HEADERS);

	return { operator: siteOperator };
};

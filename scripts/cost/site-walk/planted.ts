import type { CrawlSite } from '../crawl-regression.ts';

const RENDERED_PRODUCT = /\/product-browser\/\[\.\.\.class\]$/;
const DOCUMENT_FILE = /(?:^|\/)docs\/.+\.html$/;

/** A regression added to the pages a build answers with, to show that the check notices it. */
export const PLANTED = {
	'next-round': {
		what: 'every product page links to its own next round, without an end',
		link: (address: string, target: string) => {
			if (!RENDERED_PRODUCT.test(target)) return null;
			const url = new URL(address, 'http://walk.local');
			return `${url.pathname}?round=${Number(url.searchParams.get('round') ?? 0) + 1}`;
		},
	},
	'sign-in-links': {
		what: 'every documentation page links to sign-in with its own address',
		link: (address: string, target: string) =>
			DOCUMENT_FILE.test(target) ? `/auth/login?returnTo=${encodeURIComponent(address)}` : null,
	},
} as const;

export type PlantedRegression = keyof typeof PLANTED;

export function planted(site: CrawlSite, regression: PlantedRegression): CrawlSite {
	return {
		async answer(address, client, run, request) {
			const answer = await site.answer(address, client, run, request);
			const link = answer.target && PLANTED[regression].link(address, answer.target);
			return link ? { ...answer, body: `${answer.body}<a href="${link}">planted</a>` } : answer;
		},
	};
}

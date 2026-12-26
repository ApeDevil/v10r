import {
	BROWSER_CLIENT,
	CRAWLER_CLIENT,
	type CrawlClient,
	type CrawlSite,
	linkedAddresses,
	type SiteAnswer,
} from '../crawl-regression.ts';

const HTML_FILE = /\.html$/;
const MAX_WALK = 40_000;

export interface PublishedLink {
	address: string;
	/** The file that links to it; null for an address the sitemap or a home page publishes. */
	from: string | null;
}

/** Every address a client reaches from `starts` by following each link of each file, honouring no robots rule. */
export async function walk(site: CrawlSite, starts: readonly string[]): Promise<PublishedLink[]> {
	const found = new Map<string, string | null>(starts.map((address) => [address, null]));
	const read = new Set<string>();
	const visit = (address: string, from: string) => {
		if (!found.has(address)) found.set(address, from);
	};
	for (const [address] of found) {
		if (found.size > MAX_WALK) throw new Error(`the walk passed ${MAX_WALK} addresses, last ${address}`);
		const answer = await site.answer(address, CRAWLER_CLIENT, false);
		if (answer.answeredBy === 'file' && HTML_FILE.test(answer.target ?? '') && !read.has(answer.target as string)) {
			read.add(answer.target as string);
			for (const link of linkedAddresses(answer.body, address)) visit(link, address);
		} else if (answer.location) {
			for (const link of linkedAddresses(`<a href="${answer.location}">`, address)) visit(link, address);
		}
	}
	return [...found].map(([address, from]) => ({ address, from }));
}

export async function runsByRoute(site: CrawlSite, links: readonly PublishedLink[]): Promise<[string, number][]> {
	const runs = new Map<string, number>();
	for (const { address } of links) {
		const { answeredBy, target } = await site.answer(address, CRAWLER_CLIENT, false);
		if (answeredBy === 'function') runs.set(String(target), (runs.get(String(target)) ?? 0) + 1);
	}
	return [...runs].sort(([a, few], [b, many]) => many - few || a.localeCompare(b));
}

export const MINTED_PER_PAGE = 20;
const MINTED_PAGES = [
	'/ontology',
	'/ontology/rate-limiting',
	'/docs/foundation/principles',
	'/showcases/analytics/overview',
];

/** Addresses no page links to: the same page under a new query each time. */
export const mintedAddresses = (): string[] =>
	MINTED_PAGES.flatMap((page) =>
		Array.from({ length: MINTED_PER_PAGE }, (_, n) => `${page}?q=minted-${n}&cond=minted-${n}&utm_source=${n}`),
	);

/** What a signed-in reader opens: pages for everyone, a form, a page of live data and their own settings. */
export const JOURNEY = [
	'/',
	'/cost-efficiency',
	'/ontology',
	'/ontology/rate-limiting',
	'/docs/foundation/principles',
	'/showcases/forms/basics/contact',
	'/blog',
	'/account/settings',
];

export const ACCOUNT_SHELL = '/api/account/shell?locale=en';
export const dataAddress = (page: string) => `${page === '/' ? '' : page}/__data.json`;

/** A failed or redirected navigation is also JSON with status 200. */
export function isPageData({ status, body }: Pick<SiteAnswer, 'status' | 'body'>): boolean {
	if (status !== 200) return false;
	const data = JSON.parse(body) as { type: string; nodes?: ({ type: string } | null)[] };
	return data.type === 'data' && !(data.nodes ?? []).some((node) => node?.type === 'error');
}

export interface StatefulRequest {
	name: string;
	address: string;
	client: CrawlClient;
	holds(answer: SiteAnswer): boolean;
}

const withHeaders = (headers: Record<string, string>): CrawlClient => ({
	name: 'browser',
	headers: { ...BROWSER_CLIENT.headers, ...headers },
});

/** Requests whose right answer depends on more than the path. */
export const STATEFUL_REQUESTS: readonly StatefulRequest[] = [
	{
		name: 'Atlas search',
		address: '/ontology?q=rate',
		client: BROWSER_CLIENT,
		holds: ({ answeredBy, status }) => answeredBy === 'function' && status === 200,
	},
	{
		name: 'Atlas perspective',
		address: '/ontology?perspective=wheel',
		client: BROWSER_CLIENT,
		holds: ({ body }) => /aria-current="page" data-perspective="wheel"/.test(body),
	},
	{
		name: 'custom palette',
		address: '/cost-efficiency',
		client: withHeaders({ cookie: 'v10r_style=%7B%22pid%22%3A%22CP_ab%22%7D' }),
		holds: ({ answeredBy }) => answeredBy === 'function',
	},
	{
		name: 'Markdown on request',
		address: '/docs/foundation/principles',
		client: { name: 'agent', headers: { accept: 'text/markdown' } },
		holds: ({ location, contentType }) => /\.md$/.test(location ?? '') || contentType.includes('markdown'),
	},
];

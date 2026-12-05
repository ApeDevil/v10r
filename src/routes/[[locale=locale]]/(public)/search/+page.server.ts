import { error } from '@sveltejs/kit';
import type { Locale } from '#lib/i18n/index.ts';
import { match } from '#lib/search/match.ts';
import type { SearchResult } from '#lib/search/types.ts';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { createLimiter } from '#lib/server/http/rate-limit.ts';
import { buildSearchIndex, searchContent } from '#lib/server/search/index.ts';
import type { PageServerLoad } from './$types';

/**
 * Every distinct query is a render and a full-text read, and nothing can cache it. Sized like the
 * search API's limit (40 per 10 s), for a page a person loads far less often than they type.
 */
const limiter = createLimiter('rl:search:page', 20, '10 s');

const key = (r: SearchResult) => `${r.surface}:${r.path}:${r.anchor ?? ''}`;

export const load: PageServerLoad = async ({ url, locals }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
	const locale = (locals.locale ?? 'en') as Locale;

	if (!q) return { q: '', results: [] as SearchResult[] };

	const { success } = await limiter.limit(ipLimitKey(locals.clientIp));
	if (!success) error(429, 'Too many searches. Try again in a moment.');

	// Full results = client static lane (pages/showcases/sections/doc titles,
	// matched server-side here for SSR) + server lane (full-body docs + live blog).
	const [serverHits, staticHits] = await Promise.all([
		searchContent(q, { locale, limit: 50, scope: 'all' }),
		Promise.resolve(match(buildSearchIndex(locale), q, 50)),
	]);

	const byDest = new Map<string, SearchResult>();
	for (const r of staticHits) byDest.set(key(r), r);
	for (const r of serverHits) byDest.set(key(r), r); // server (richer snippet) wins

	const results = Array.from(byDest.values()).sort((a, b) => b.score - a.score);
	return { q, results };
};

export const prerender = false;

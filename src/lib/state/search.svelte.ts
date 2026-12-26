/**
 * Universal search engine (client).
 *
 * Lane A (instant): matches a per-locale shard in-browser — zero network per
 * keystroke, immune to DB cold-start. The shard moves only once the palette is
 * used (`ensureLoaded`, or a non-empty query), so a page load never fetches it.
 * Lane B (debounced): hits `GET /api/search` for full-body docs + live blog,
 * aborting stale requests.
 *
 * Paths in the shard are locale-bare; consumers localize hrefs at render.
 */

import type { Locale } from '#lib/i18n/index.ts';
import { match } from '#lib/search/match.ts';
import type { SearchRecord, SearchResult } from '#lib/search/types.ts';

export type SearchStatus = 'idle' | 'loading' | 'done' | 'error';

export function createSearchEngine() {
	let query = $state('');
	let locale = $state<Locale>('en');
	let records = $state.raw<SearchRecord[]>([]);
	let asyncResults = $state.raw<SearchResult[]>([]);
	let status = $state<SearchStatus>('idle');

	let shard: { locale: Locale; controller: AbortController } | null = null;
	let controller: AbortController | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;

	const instant = $derived(query.trim().length > 0 ? match(records, query, 24) : []);

	function loadShard(loc: Locale) {
		if (shard?.locale === loc) return;
		shard?.controller.abort();
		const request = { locale: loc, controller: new AbortController() };
		shard = request;
		fetch(`/api/search-index/${loc}`, { signal: request.controller.signal })
			.then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
			.then((body: SearchRecord[]) => {
				if (shard !== request) return;
				records = body;
			})
			.catch(() => {
				if (shard === request) shard = null;
			});
	}

	function dropShard() {
		shard?.controller.abort();
		shard = null;
		records = [];
	}

	function runAsync(q: string) {
		controller?.abort();
		controller = new AbortController();
		fetch(`/api/search?q=${encodeURIComponent(q)}&locale=${locale}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
			.then((body) => {
				asyncResults = body?.data?.items ?? [];
				status = 'done';
			})
			.catch((err: unknown) => {
				if ((err as { name?: string })?.name === 'AbortError') return;
				asyncResults = [];
				status = 'error';
			});
	}

	return {
		get records() {
			return records;
		},
		get instant() {
			return instant;
		},
		get async() {
			return asyncResults;
		},
		get status() {
			return status;
		},
		ensureLoaded() {
			loadShard(locale);
		},
		setLocale(loc: Locale) {
			if (shard && shard.locale !== loc) dropShard();
			locale = loc;
		},
		setQuery(q: string) {
			query = q;
			if (q.trim()) loadShard(locale);
			if (timer) clearTimeout(timer);
			if (!q.trim()) {
				controller?.abort();
				asyncResults = [];
				status = 'idle';
				return;
			}
			status = 'loading';
			timer = setTimeout(() => runAsync(q), 300);
		},
		reset() {
			query = '';
			asyncResults = [];
			status = 'idle';
			controller?.abort();
			if (timer) clearTimeout(timer);
		},
	};
}

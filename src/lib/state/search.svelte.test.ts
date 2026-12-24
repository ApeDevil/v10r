import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Locale } from '#lib/i18n/index.ts';
import type { SearchRecord } from '#lib/search/types.ts';
import { createSearchEngine } from './search.svelte';

function record(locale: Locale, title: string): SearchRecord {
	return {
		id: `page:${locale}:/${title}`,
		surface: 'page',
		locale,
		localeFallback: false,
		title,
		path: `/${title.toLowerCase()}`,
		anchor: null,
		breadcrumb: [],
		authScope: 'public',
	};
}

interface PendingShard {
	url: string;
	signal: AbortSignal;
	respond: (records: SearchRecord[]) => void;
	fail: (status: number) => void;
}

let shards: PendingShard[];

function shardRequests() {
	return shards.map((shard) => shard.url);
}

async function settle() {
	await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
	shards = [];
	vi.stubGlobal(
		'fetch',
		vi.fn((url: string, init?: RequestInit) => {
			if (!url.startsWith('/api/search-index/')) return Promise.resolve(Response.json({ data: { items: [] } }));
			return new Promise<Response>((resolve, reject) => {
				const signal = init?.signal as AbortSignal;
				signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
				shards.push({
					url,
					signal,
					respond: (records) => resolve(Response.json(records)),
					fail: (status) => resolve(new Response(null, { status })),
				});
			});
		}),
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('createSearchEngine shard loading', () => {
	it('moves nothing while the palette is unused: locale set, empty query, reset', () => {
		const search = createSearchEngine();
		search.setLocale('de');
		search.setQuery('');
		search.setQuery('   ');
		search.reset();
		expect(shardRequests()).toEqual([]);
	});

	it('loads the active locale once on first use, however often the palette opens', async () => {
		const search = createSearchEngine();
		search.setLocale('de');
		search.ensureLoaded();
		search.ensureLoaded();
		search.setQuery('heat');
		expect(shardRequests()).toEqual(['/api/search-index/de']);

		shards[0].respond([record('de', 'Heat')]);
		await settle();
		search.reset();
		search.ensureLoaded();
		expect(shardRequests()).toHaveLength(1);
		search.setQuery('heat');
		expect(search.instant.map((result) => result.title)).toEqual(['Heat']);
	});

	it('a typed query is enough to load the shard', () => {
		const search = createSearchEngine();
		search.setQuery('docs');
		expect(shardRequests()).toEqual(['/api/search-index/en']);
	});

	it('a locale change aborts the pending shard and never applies its late answer', async () => {
		const search = createSearchEngine();
		search.ensureLoaded();
		search.setLocale('ru');
		expect(shards[0].signal.aborted).toBe(true);
		shards[0].respond([record('en', 'Stale')]);
		await settle();

		search.ensureLoaded();
		expect(shardRequests()).toEqual(['/api/search-index/en', '/api/search-index/ru']);
		shards[1].respond([record('ru', 'Fresh')]);
		await settle();
		search.setQuery('e');
		expect(search.instant.map((result) => result.title)).toEqual(['Fresh']);
	});

	it('a locale change drops the loaded shard so no result shows in the wrong language', async () => {
		const search = createSearchEngine();
		search.ensureLoaded();
		shards[0].respond([record('en', 'Heat')]);
		await settle();
		search.setQuery('heat');
		expect(search.instant).toHaveLength(1);

		search.setLocale('de');
		expect(search.instant).toEqual([]);
		search.setLocale('de');
		expect(shardRequests()).toHaveLength(1);
	});

	it('recovers from a failed shard on the next use', async () => {
		const search = createSearchEngine();
		search.ensureLoaded();
		shards[0].fail(503);
		await settle();
		search.ensureLoaded();
		expect(shardRequests()).toEqual(['/api/search-index/en', '/api/search-index/en']);
		shards[1].respond([record('en', 'Heat')]);
		await settle();
		search.setQuery('heat');
		expect(search.instant.map((result) => result.title)).toEqual(['Heat']);
	});

	it('says a search is under way from the first keystroke, and tells a failure from an empty answer', async () => {
		vi.useFakeTimers();
		const search = createSearchEngine();
		search.setQuery('heat');
		expect(search.status).toBe('loading');
		await vi.advanceTimersByTimeAsync(300);
		expect(search.status).toBe('done');
		vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }));
		search.setQuery('heating');
		await vi.advanceTimersByTimeAsync(300);
		expect(search.status).toBe('error');
	});

	it('keeps the debounced server lane for a typed query', async () => {
		vi.useFakeTimers();
		const search = createSearchEngine();
		search.setQuery('heat');
		await vi.advanceTimersByTimeAsync(300);
		expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toContain('/api/search?q=heat&locale=en');
	});
});

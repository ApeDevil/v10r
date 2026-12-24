import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const STYLE_URL = 'https://basemaps.test/style.json';
const TILES_URL = 'https://tiles.basemaps.cartocdn.com/tiles.json';

let requests: string[];
let failing: boolean;
let fetchRewrittenStyle: typeof import('./map-theme').fetchRewrittenStyle;

beforeEach(async () => {
	requests = [];
	failing = false;
	vi.stubGlobal('fetch', async (url: string) => {
		requests.push(url);
		if (failing) return new Response('', { status: 503 });
		return Response.json(
			url === STYLE_URL ? { sources: { carto: { type: 'vector', url: TILES_URL } } } : { tiles: [`${TILES_URL}/{z}`] },
		);
	});
	vi.resetModules();
	({ fetchRewrittenStyle } = await import('./map-theme'));
});
afterEach(() => vi.unstubAllGlobals());

describe('fetchRewrittenStyle', () => {
	it('loads one style once for three maps on a page and gives each its own copy', async () => {
		const styles = await Promise.all(Array.from({ length: 3 }, () => fetchRewrittenStyle(STYLE_URL)));

		expect(requests).toEqual([STYLE_URL, 'https://basemaps.cartocdn.com/tiles.json']);
		expect(styles[1]).toEqual(styles[0]);
		expect(styles[1]).not.toBe(styles[0]);
	});

	it('asks again after a failed load', async () => {
		failing = true;
		await expect(fetchRewrittenStyle(STYLE_URL)).rejects.toThrow('503');
		failing = false;
		await expect(fetchRewrittenStyle(STYLE_URL)).resolves.toHaveProperty('sources');
	});
});

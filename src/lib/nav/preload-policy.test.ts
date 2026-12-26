import { describe, expect, it } from 'vitest';
import { dataPreloadIsFile } from './preload-policy.ts';

const preloadsFile = (path: string, cookies = '') => dataPreloadIsFile(new URL(path, 'https://v10r.test'), cookies);

describe('dataPreloadIsFile', () => {
	it('preloads data of pages served as files', () => {
		for (const path of [
			'/',
			'/cost-efficiency',
			'/de/cost-efficiency',
			'/ru/ontology',
			'/ontology/static-delivery',
			'/showcases/forms',
		])
			expect(preloadsFile(path), path).toBe(true);
	});

	it('holds back data a function would answer', () => {
		for (const path of [
			'/blog',
			'/de/blog',
			'/blog/some-post',
			'/ru/blog/tag/x',
			'/search',
			'/auth/login',
			'/de/auth/login',
			'/showcases/forms/basics/contact',
			'/showcases/cycle/anything/deeper',
			'/showcases/experiences',
			'/showcases/experiences/e1',
			'/showcases/3d/product-browser/heat-pump',
		])
			expect(preloadsFile(path), path).toBe(false);
	});

	it('does not read a locale-like word as a locale prefix', () => {
		expect(preloadsFile('/delivery')).toBe(true);
		expect(preloadsFile('/research/blog')).toBe(true);
	});

	it('holds back a file page when the request carries state only the server answers', () => {
		expect(preloadsFile('/ontology?perspective=wheel')).toBe(false);
		expect(preloadsFile('/ontology/static-delivery?settle=x')).toBe(false);
		expect(preloadsFile('/ontology/static-delivery?cond=x')).toBe(true);
		expect(preloadsFile('/ontology/static-delivery?view=anatomy')).toBe(true);
		expect(preloadsFile('/ontology', 'theme=dark; atlas-perspective=wheel')).toBe(false);
		expect(preloadsFile('/ontology', 'theme=dark')).toBe(true);
		expect(preloadsFile('/cost-efficiency?perspective=wheel')).toBe(true);
	});
});

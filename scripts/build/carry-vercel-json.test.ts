import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { carryVercelJson, literalSourceToRouteSrc, type VercelJson } from './carry-vercel-json';

const adapterConfig = {
	version: 3,
	routes: [{ src: '.*', continue: true }, { handle: 'filesystem' }],
	overrides: {},
};

describe('carryVercelJson', () => {
	it('carries the committed vercel.json: both crons and the service-worker header', () => {
		const vercelJson = JSON.parse(readFileSync('vercel.json', 'utf-8')) as VercelJson;
		const carried = carryVercelJson(adapterConfig, vercelJson);

		expect(carried.crons).toEqual(vercelJson.crons);
		expect(carried.routes?.[0]).toEqual({
			src: '^/service-worker\\.js$',
			headers: { 'Cache-Control': 'no-cache' },
			continue: true,
		});
		expect(carried.routes?.slice(1)).toEqual(adapterConfig.routes);
		expect(carried.overrides).toEqual({});
	});

	it('is idempotent', () => {
		const vercelJson = JSON.parse(readFileSync('vercel.json', 'utf-8')) as VercelJson;
		const once = carryVercelJson(adapterConfig, vercelJson);
		expect(carryVercelJson(once, vercelJson)).toEqual(once);
	});

	it('leaves the config without a crons key when there are none', () => {
		expect(carryVercelJson(adapterConfig, {})).not.toHaveProperty('crons');
	});
});

describe('literalSourceToRouteSrc', () => {
	it('anchors and escapes a literal path', () => {
		expect(literalSourceToRouteSrc('/a/b.v2.json')).toBe('^/a/b\\.v2\\.json$');
	});

	it.each(['/blog/:slug', '/(.*)', '/assets/*'])('refuses the pattern %s', (source) => {
		expect(() => literalSourceToRouteSrc(source)).toThrow(/pattern/);
	});
});

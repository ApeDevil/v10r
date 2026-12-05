import { describe, expect, it } from 'vitest';
import { readUrlState, urlStateHref } from '#lib/state/url-state.ts';
import { EXPLAINED, EXPLAINER_SHOWN, subjectOfToken, subjectToken } from './explainer-address.ts';

describe('explainer address', () => {
	it('spells a subject path as a token and back', () => {
		const subject = 'heat-pump/air-to-water/split';
		expect(subjectToken(subject)).toBe('heat-pump.air-to-water.split');
		expect(subjectOfToken(subjectToken(subject))).toBe(subject);
		expect(EXPLAINED.explain.parse(subjectToken(subject))).toBe(subjectToken(subject));
	});

	it('reads anything that is not a token as no explanation', () => {
		expect(EXPLAINED.explain.parse('<script>')).toBeNull();
		expect(EXPLAINED.explain.parse(null)).toBeNull();
	});

	it('adds an explanation to an address without touching its path or other params', () => {
		const url = new URL('https://example.test/showcases/3d/product-browser/heat-pump?x=1');
		expect(urlStateHref(url, EXPLAINED, { explain: 'heat-pump' })).toBe(
			'/showcases/3d/product-browser/heat-pump?x=1&explain=heat-pump',
		);
	});

	it('writes only what differs from the default view', () => {
		const url = new URL('https://example.test/p?explain=heat-pump');
		expect(urlStateHref(url, EXPLAINER_SHOWN, { mode: 'revealed', step: null })).toBe('/p?explain=heat-pump');
		const stated = urlStateHref(url, EXPLAINER_SHOWN, { mode: 'exploded', step: 'compression', paused: true });
		expect(readUrlState(new URL(`https://example.test${stated}`).searchParams, EXPLAINER_SHOWN)).toEqual({
			mode: 'exploded',
			step: 'compression',
			element: null,
			paused: true,
		});
	});
});

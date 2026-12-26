import { afterEach, describe, expect, it, vi } from 'vitest';
import { params } from './params';

/** The router's own call: a matcher is a Standard Schema, and only `issues` refuses. */
const match = (segment: string) => params.locale['~standard'].validate(segment);

describe('locale param matcher', () => {
	it('returns the segment for a supported locale', () => {
		for (const locale of ['en', 'de', 'ru']) expect(match(locale)).toEqual({ value: locale });
	});

	// A boolean result would be a matched value (`false`), and `[[locale=locale]]` would then
	// swallow the first segment of every unprefixed URL.
	it('refuses every other first segment', () => {
		for (const segment of ['blog', 'admin', 'api', 'EN', 'de-DE', '']) {
			expect(match(segment)).toHaveProperty('issues');
		}
	});
});

describe('unrouted param matcher', () => {
	const matchUnrouted = (path: string) => params.unrouted['~standard'].validate(path);

	afterEach(() => vi.unstubAllGlobals());

	it('takes any address on the server', () => {
		vi.stubGlobal('window', undefined);
		expect(matchUnrouted('no/such/page')).toEqual({ value: 'no/such/page' });
	});

	it('refuses every address in the browser, so links to files stay plain navigations', () => {
		vi.stubGlobal('window', {});
		expect(matchUnrouted('llms.txt')).toHaveProperty('issues');
	});
});

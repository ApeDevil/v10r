import { describe, expect, it } from 'vitest';
import { anatomyReaderState, type Narrowable, returnStage } from './anatomy-reader-state.ts';

const ALLOWED: Narrowable = {
	views: ['taxonomy', 'evidence'],
	kinds: ['pattern'],
	maturities: ['verified'],
	groups: ['data'],
	relationships: ['builds_on', 'composes', 'references'],
};
const read = (search: string, device = {}) => anatomyReaderState(new URLSearchParams(search), device, ALLOWED);

describe('anatomyReaderState', () => {
	it('opens no reading until the address asks for a known one', () => {
		expect(read('').view).toBeNull();
		expect(read('view=evidence').view).toBe('evidence');
		expect(read('view=everything').view).toBeNull();
	});

	it('carries the narrowing it knows and drops the rest', () => {
		expect(read('q=cache&kind=pattern&maturity=nonsense&group=data&rel=composes&rel=bogus').narrowing).toEqual({
			q: 'cache',
			kind: 'pattern',
			maturity: '',
			group: 'data',
			rel: ['composes'],
		});
		expect(read(`q=${'x'.repeat(300)}`).narrowing.q).toHaveLength(200);
	});

	it('reads every relationship type named as none named', () => {
		expect(read('rel=builds_on&rel=composes&rel=references').narrowing.rel).toEqual([]);
	});
});

describe('returnStage', () => {
	it('prefers the address, then what the device chose, then the screen', () => {
		const stage = (search: string, device = {}) => returnStage(new URLSearchParams(search), device);
		expect(stage('from=wheel', { remembered: 'plate' })).toBe('wheel');
		expect(stage('from=anatomy', { remembered: 'plate' })).toBe('plate');
		expect(stage('', { remembered: 'nonsense', compact: true })).toBe('plate');
		expect(stage('')).toBe('strata');
	});
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackCenterEngagement } from './center-engagement';

const VIEWPORT = 800;
let touch = true;
let scrollTop = 0;
let listeners = new Map<string, () => void>();
let releases: (() => void)[] = [];

function card(top: number) {
	const seen = { centered: false };
	const el = {
		getBoundingClientRect: () => ({ top: top - scrollTop, bottom: top + 300 - scrollTop }),
	} as HTMLElement;
	releases.push(trackCenterEngagement(el, (value) => (seen.centered = value)));
	return seen;
}

const scrollTo = (top: number) => {
	scrollTop = top;
	listeners.get('scroll')?.();
	vi.runAllTimers();
};

beforeEach(() => {
	vi.useFakeTimers();
	touch = true;
	scrollTop = 0;
	listeners = new Map();
	vi.stubGlobal('window', {
		innerHeight: VIEWPORT,
		matchMedia: () => ({ matches: touch, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
		addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
		removeEventListener: (type: string) => listeners.delete(type),
	});
	vi.stubGlobal('requestAnimationFrame', (run: () => void) => setTimeout(run, 16));
	vi.stubGlobal('cancelAnimationFrame', clearTimeout);
});

afterEach(() => {
	for (const release of releases) release();
	releases = [];
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('trackCenterEngagement', () => {
	it('moves one spotlight down the list as the page scrolls', () => {
		const cards = [card(0), card(320), card(640), card(960)];
		const spotlight = () => cards.flatMap(({ centered }, index) => (centered ? [index] : []));
		vi.runAllTimers();
		expect(spotlight()).toEqual([1]);
		scrollTo(400);
		expect(spotlight()).toEqual([2]);
		scrollTo(5000);
		expect(spotlight()).toEqual([]);
	});

	it('never engages where hover exists', () => {
		touch = false;
		const only = card(250);
		vi.runAllTimers();
		scrollTo(10);
		expect(only.centered).toBe(false);
	});

	it('stops listening when the last card leaves', () => {
		card(250);
		expect(listeners.size).toBeGreaterThan(0);
		releases.pop()?.();
		expect(listeners.size).toBe(0);
	});
});

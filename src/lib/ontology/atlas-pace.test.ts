import { describe, expect, it } from 'vitest';
import { focusTiers, isAtlasPace, PACE_REACH } from './atlas-pace.ts';

// a - b - c - d, and e on its own
const links = [
	{ from: 'a', to: 'b' },
	{ from: 'c', to: 'b' },
	{ from: 'c', to: 'd' },
];

describe('focus tiers: the focus sharp, the next ring previewed, the rest faint', () => {
	it('at the landmarks pace draws only the focus sharp and previews its neighbours, either direction', () => {
		const tiers = focusTiers(['b'], links, PACE_REACH.landmarks);
		expect(Object.fromEntries(tiers)).toEqual({ b: 'sharp', a: 'previewed', c: 'previewed' });
	});

	it('one pace deeper draws the neighbours sharp and previews the ring after them', () => {
		const tiers = focusTiers(['b'], links, PACE_REACH.neighbourhood);
		expect(Object.fromEntries(tiers)).toEqual({ b: 'sharp', a: 'sharp', c: 'sharp', d: 'previewed' });
	});

	it('leaves an unreachable record faint (absent) and adds a selection chain as sharp', () => {
		const tiers = focusTiers(['a'], links, 0, ['d']);
		expect(tiers.has('e')).toBe(false);
		expect(tiers.get('d')).toBe('sharp');
	});

	it('knows only its three paces', () => {
		expect(['landmarks', 'neighbourhood', 'everything'].every(isAtlasPace)).toBe(true);
		expect(isAtlasPace('all')).toBe(false);
		expect(isAtlasPace(null)).toBe(false);
	});
});

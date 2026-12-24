import { describe, expect, it } from 'vitest';
import { atlasTour } from './atlas-tour.ts';

const records = [
	{ id: 'rate-limiting', title: 'Rate limiting' },
	{ id: 'b', title: 'B' },
	{ id: 'c', title: 'C' },
];
const links = [
	{ from: 'b', to: 'rate-limiting' },
	{ from: 'rate-limiting', to: 'b' },
	{ from: 'c', to: 'rate-limiting' },
];

describe('the Atlas tour', () => {
	it('shows the whole map, then each landmark in order, then hands over', () => {
		const stops = atlasTour(records, links, ['rate-limiting', 'b']);
		expect(stops.map((stop) => stop.focus)).toEqual(['everything', 'rate-limiting', 'b', null]);
		expect(stops[0].text).toContain('3 dots');
	});

	it('counts each connected record once', () => {
		expect(atlasTour(records, links, ['rate-limiting'])[1].text).toMatch(/Connected to 2 more\.$/);
	});

	it('still introduces a landmark nobody has written words for', () => {
		expect(atlasTour(records, links, ['b'])[1]).toEqual({
			focus: 'b',
			title: 'B',
			text: 'One of the best places to start. Connected to 1 more.',
		});
	});
});

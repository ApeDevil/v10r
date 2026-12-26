import { describe, expect, it } from 'vitest';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import { buildCatalog } from './catalog';
import { patternAreas } from './pattern-cards';

const cards = patternAreas(buildCatalog(), 'en').flatMap((area) => area.cards);

describe('pattern cards', () => {
	it('draw a picture for every record', () => {
		expect(cards.filter((card) => !card.plate).map((card) => card.id)).toEqual([]);
	});

	it('offer no demo of a showcase that the showcase catalog leaves out', () => {
		const catalogued = new Set(showcases.map((card) => card.href.split('/')[2]));
		const demos = cards.flatMap((card) => card.live?.match(/^\/showcases\/([^/?#]+)/)?.[1] ?? []);
		expect(demos.filter((name) => !catalogued.has(name))).toEqual([]);
	});

	it('offer a live demo only at a page every visitor can open', () => {
		const demos = cards.flatMap((card) => card.live ?? []);
		expect(demos.length).toBeGreaterThan(100);
		expect(demos.filter((path) => /^\/(admin|account|api|pair)|\[/.test(path))).toEqual([]);
	});
});

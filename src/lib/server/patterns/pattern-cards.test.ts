import { describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';
import { patternAreas } from './pattern-cards';
import { PLAIN_WORDS } from './plain-words';
import { PATTERNS } from './registry';

const MAX_SENTENCE = 130;
const cards = patternAreas(buildCatalog(), 'en').flatMap((area) => area.cards);

describe('pattern cards', () => {
	it('say in one short plain sentence what every record does, and name no other record', () => {
		expect(Object.keys(PLAIN_WORDS).sort()).toEqual(PATTERNS.map((pattern) => pattern.id).sort());
		for (const [id, words] of Object.entries(PLAIN_WORDS)) {
			expect(words.length, id).toBeLessThanOrEqual(MAX_SENTENCE);
			expect(words, id).toMatch(/^\S.*\.$/);
		}
	});

	it('draw a picture for every record', () => {
		expect(cards.filter((card) => !card.plate).map((card) => card.id)).toEqual([]);
	});

	it('offer a live demo only at a page every visitor can open', () => {
		const demos = cards.flatMap((card) => card.live ?? []);
		expect(demos.length).toBeGreaterThan(100);
		expect(demos.filter((path) => /^\/(admin|account|api|pair)|\[/.test(path))).toEqual([]);
	});
});

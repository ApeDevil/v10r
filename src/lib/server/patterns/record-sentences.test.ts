import { describe, expect, it } from 'vitest';
import recordSentences from './record-sentences.json' with { type: 'json' };
import { PATTERNS } from './registry';

describe('the sentence of each pattern record', () => {
	it('exists for every record and for nothing else', () => {
		expect(Object.keys(recordSentences).sort()).toEqual(PATTERNS.map(({ id }) => id).sort());
	});

	it.each(Object.entries(recordSentences))('%s is one complete sentence of at most 120 characters', (_, sentence) => {
		expect(sentence.length).toBeLessThanOrEqual(120);
		expect(sentence).toMatch(/^\S.*[^.]\.$/);
		expect(sentence).not.toContain('…');
	});
});

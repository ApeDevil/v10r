import { describe, expect, it } from 'vitest';
import { readAloudLabels } from './labels';

describe('readAloudLabels', () => {
	for (const locale of ['en', 'de', 'ru'] as const) {
		it(`names the section and contains the visible words (${locale})`, () => {
			const labels = readAloudLabels('Cultivation', locale);
			for (const name of [labels.name, labels.stopName, labels.unavailableName]) expect(name).toContain('Cultivation');
			// Label in name (WCAG 2.5.3): a speech-input user says what they see.
			expect(labels.name.toLowerCase()).toContain(labels.action.toLowerCase());
			expect(labels.stopName.toLowerCase()).toContain(labels.stop.toLowerCase());
			expect(labels.unavailableName.toLowerCase()).toContain(labels.noVoice.toLowerCase());
		});
	}

	it('speaks the language of the page being written', () => {
		expect(readAloudLabels('X', 'de').action).not.toBe(readAloudLabels('X', 'en').action);
		expect(readAloudLabels('X', 'ru').action).not.toBe(readAloudLabels('X', 'en').action);
	});
});

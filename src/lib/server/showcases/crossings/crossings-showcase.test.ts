import { describe, expect, it } from 'vitest';
import { CROSSINGS } from '#lib/server/crossings/index.ts';
import { crossingsShowcase } from './crossings-showcase.ts';

const shown = crossingsShowcase('en').map.kinds.flatMap(({ crossings }) => crossings);

describe('the map of crossings', () => {
	it('shows every crossing once, with seven answers each', () => {
		expect(shown.map(({ id }) => id).sort()).toEqual(CROSSINGS.map(({ id }) => id).sort());
		for (const { answers } of shown) expect(answers).toHaveLength(7);
	});

	it('shows every gap that a contract states', () => {
		const gaps = (answers: readonly { gap?: string }[]) => answers.flatMap(({ gap }) => gap ?? []);
		const stated = CROSSINGS.flatMap(({ answers }) => gaps(Object.values(answers) as { gap?: string }[]));
		expect(stated.length).toBeGreaterThan(0);
		expect(shown.flatMap(({ answers }) => gaps(answers)).sort()).toEqual(stated.sort());
	});

	it('names no file, setting, address or host', () => {
		const text = JSON.stringify(shown);
		for (const private_ of [
			/src\//,
			/\.ts\b/,
			/https?:/,
			/\b[A-Z]+_[A-Z_]+\b/,
			/\/api\//,
			/\b[\w-]+\.(com|io|dev|net|org|app)\b/,
		])
			expect(text).not.toMatch(private_);
		for (const host of CROSSINGS.flatMap(({ code }) => code.browserHosts)) expect(text).not.toContain(host);
	});

	it.each(['de', 'ru'] as const)('has its own words in %s', (locale) => {
		const words = crossingsShowcase(locale);
		const english = crossingsShowcase('en');
		for (const part of ['words', 'agreement', 'attack', 'messageAttacks', 'garage'] as const)
			for (const [key, text] of Object.entries(words[part]))
				if (text === (english[part] as Record<string, string>)[key]) expect(text).toMatch(/^Website$/);
	});
});

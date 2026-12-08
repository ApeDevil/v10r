import { describe, expect, it } from 'vitest';
import { load } from './+page.server';
import { GARDEN_READING_SECTIONS } from './reading-targets';

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = (locale: 'en' | 'de' | 'ru') => load({ locals: { locale } } as never) as Loaded;
const controlsOf = (html: string) => [...html.matchAll(/data-read-aloud="([^"]+)"/g)].map((match) => match[1]);

describe('the Read aloud inventory of /code-garden', () => {
	it('draws exactly one control per inventoried section, and none elsewhere', () => {
		for (const locale of ['en', 'de', 'ru'] as const)
			for (const perspective of page(locale).perspectives) {
				const inventory = GARDEN_READING_SECTIONS[perspective.id as keyof typeof GARDEN_READING_SECTIONS];
				expect(controlsOf(perspective.html), `${locale} ${perspective.id}`).toEqual([...inventory]);
				for (const id of inventory) expect(perspective.html).toContain(`<section id="${id}"`);
			}
	});

	it('gives every control a name in the page language that says which section it reads', () => {
		const de = page('de');
		const philosophy = de.perspectives.find((perspective) => perspective.id === 'philosophy')?.html ?? '';
		const names = [...philosophy.matchAll(/data-read-aloud-name="([^"]+)"/g)].map((match) => match[1]);
		expect(names).toHaveLength(2);
		expect(new Set(names).size).toBe(2);
		for (const name of names) expect(name).toMatch(/^Vorlesen: /);
		expect(de.readAloudIntro.name).toBe(`Vorlesen: ${de.title}`);
	});

	it('starts hidden, so a page read without script shows no control that cannot work', () => {
		for (const perspective of page('en').perspectives)
			for (const control of perspective.html.match(/<button[^>]*data-read-aloud=[^>]*>/g) ?? [])
				expect(control).toMatch(/\shidden(\s|=|>)/);
	});
});

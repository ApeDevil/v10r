import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { load } from './+page.server';
import Page from './+page.svelte';
import { ASSURANCE_PERSPECTIVES } from './perspectives';

type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = (locale: 'en' | 'de' | 'ru') => load({ locals: { locale } } as never) as Loaded;
const perspective = (data: Loaded, id: string) => data.perspectives.find((entry) => entry.id === id)?.html ?? '';

describe('the /assurance page', () => {
	it('draws the five perspectives in the build, in every language', () => {
		for (const locale of ['en', 'de', 'ru'] as const) {
			const data = page(locale);
			expect(data.perspectives.map((entry) => entry.id)).toEqual(ASSURANCE_PERSPECTIVES.map((entry) => entry.id));
			const html = render(Page, { props: { data: { ...data, locale } as never } }).body;
			expect(html, locale).not.toMatch(/undefined|NaN|\[object Object\]|assurance_[a-z_]+/);
			for (const entry of data.perspectives) {
				expect(html).toContain(`id="${entry.id}"`);
				expect(entry.html.length, entry.id).toBeGreaterThan(800);
			}
			expect(data.credo).toMatch(/^Say what is claimed\./);
			expect(data.further.length).toBeGreaterThanOrEqual(3);
		}
	});

	it('labels every piece of evidence verification, validation or both, in the reader’s language', () => {
		const evidence = perspective(page('de'), 'evidence');
		for (const kind of ['verification', 'validation', 'both']) expect(evidence).toContain(`data-kind="${kind}"`);
		expect(evidence).toContain('>Verifikation</span>');
	});

	it('shows the records with the maturity the registry derives, linked in the locale being built', () => {
		const evidence = perspective(page('ru'), 'evidence');
		expect(evidence).toContain('href="/ru/ontology/software-assurance"');
		expect(evidence).toContain('href="/ru/ontology/formal-verification"');
		expect(evidence).not.toMatch(/data-kind="maturity"[^>]*>proven</);
	});

	it('offers narration on the explanatory sections and none on tables, captions or the formula', () => {
		const data = page('en');
		const narrated = data.perspectives.flatMap((entry) =>
			[...entry.html.matchAll(/data-read-aloud="([^"]+)"/g)].map((match) => match[1]),
		);
		for (const entry of data.perspectives) expect(narrated, entry.id).toContain(entry.id);
		for (const heading of [
			'what-heading',
			'limits-heading',
			'maturity-heading',
			'invariant-heading',
			'risk-heading',
			'guide-heading',
			'residual-heading',
			'bypass-heading',
			'formal-heading',
			'lean-heading',
		])
			expect(narrated).toContain(heading);
		for (const heading of ['evidence-heading', 'factors-heading', 'parts-heading', 'alternatives-heading'])
			expect(narrated).not.toContain(heading);
		expect(perspective(data, 'invariant')).toMatch(/<figure class="plate" data-read-aloud-skip/);
		expect(data.narrationTemplate).toContain('data-read-aloud-template');
	});
});

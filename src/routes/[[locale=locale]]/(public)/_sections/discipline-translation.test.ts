import { beforeAll, describe, expect, it } from 'vitest';
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { DOCTRINE_CATALOGUES, SCALE_MODEL_CATALOGUE } from '#lib/server/doctrine-translation/index.ts';
import { load as assurance } from '../assurance/+page.server';
import { load as codeGarden } from '../code-garden/+page.server';
import { load as ced } from '../cost-efficiency/+page.server';
import { load as scalability } from '../scalability/+page.server';

type Address = keyof typeof DOCTRINE_CATALOGUES;

const PAGES: Record<Address, (event: never) => unknown> = {
	'/assurance': assurance,
	'/cost-efficiency': ced,
	'/code-garden': codeGarden,
	'/scalability': scalability,
};

/** The reference parts that stay English on a translated page; each opens with the note that says so. */
const ENGLISH_REFERENCES: Record<Address, number> = {
	'/assurance': 2,
	'/cost-efficiency': 11,
	'/code-garden': 2,
	'/scalability': 2,
};

const drawn = {} as Record<Address, Record<Locale, string>>;
const markup = (data: unknown): string =>
	typeof data === 'string' ? data : data && typeof data === 'object' ? Object.values(data).map(markup).join('\n') : '';
const plain = (html: string) =>
	html
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/\s+/g, ' ');

describe('the discipline pages in another language', () => {
	beforeAll(async () => {
		for (const [address, load] of Object.entries(PAGES) as [Address, (event: never) => unknown][]) {
			drawn[address] = {} as Record<Locale, string>;
			for (const locale of ['en', 'de', 'ru'] as const)
				drawn[address][locale] = plain(markup(await load({ locals: { locale } } as never)));
		}
	}, 60_000);

	it.each(Object.keys(PAGES) as Address[])('%s holds no translation of a sentence it no longer says', (address) => {
		const unused = Object.keys(DOCTRINE_CATALOGUES[address]).filter(
			(english) => !(english in SCALE_MODEL_CATALOGUE) && !drawn[address].en.includes(english),
		);
		expect(unused).toEqual([]);
	});

	it.each(Object.keys(PAGES) as Address[])('%s says which of its parts stay in English', (address) => {
		for (const locale of ['de', 'ru'] as const) {
			const note = m.nav_discipline_reference_note({}, { locale });
			expect(drawn[address][locale].split(`>${note}<`).length - 1, locale).toBe(ENGLISH_REFERENCES[address]);
		}
		expect(drawn[address].en).not.toContain(m.nav_discipline_reference_note({}, { locale: 'en' }));
	});
});

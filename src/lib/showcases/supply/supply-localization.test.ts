import { describe, expect, it } from 'vitest';
import { type Locale, locales } from '#lib/i18n/index.ts';
import { adviseAdoption } from './supply-adoption.ts';
import { SUPPLY_ADOPTION_CASES } from './supply-adoption-cases.ts';
import { loadAdoptionWords } from './supply-adoption-catalogs.ts';
import { SUPPLY_ADOPTION_EXAMPLES } from './supply-adoption-examples.ts';
import adoptionRules from './supply-adoption-rules.json';
import { adoptionPhrases } from './supply-adoption-words.ts';
import { SUPPLY_FIXTURES } from './supply-fixtures.ts';
import { loadInspectorWords } from './supply-inspector-catalogs.ts';
import { inspectorPhrases } from './supply-inspector-words.ts';
import { pictureFrames } from './supply-picture.ts';

const TRANSLATED = locales.filter((locale) => locale !== 'en');
const [english, englishInspector] = await Promise.all([loadAdoptionWords('en'), loadInspectorWords('en')]);
const SLOT = /\{\w+\}/g;

function leaves(value: unknown, path = ''): [string, string][] {
	if (typeof value === 'string') return [[path, value]];
	if (value === null || typeof value !== 'object') return [];
	return Object.entries(value).flatMap(([key, child]) => leaves(child, `${path}/${key}`));
}

const shape = (value: unknown) =>
	leaves(value).map(([path, text]) => [path, [...new Set(text.match(SLOT) ?? [])].sort().join()]);

describe.each(TRANSLATED)('the %s catalogs', (locale) => {
	it('say everything the English ones say, with the same slots', async () => {
		const [adoption, inspector] = await Promise.all([loadAdoptionWords(locale), loadInspectorWords(locale)]);
		expect(shape({ ...adoption, rules: null })).toEqual(shape(english));
		expect(shape({ ...inspector, counts: null })).toEqual(shape({ ...englishInspector, counts: null }));
		for (const [path, text] of [...leaves(adoption), ...leaves(inspector)]) expect(text.trim(), path).not.toBe('');
	});

	it('translate every text of the rules', async () => {
		const { rules } = await loadAdoptionWords(locale);
		if (!rules) throw new Error('no translated rules');
		const paths = (value: unknown) => leaves(value).map(([path]) => path);
		const limits = Object.fromEntries(
			Object.entries(adoptionRules.limits).map(([name, { unit, evidence, range }]) => [
				name,
				{ unit, evidence, range },
			]),
		);
		expect(paths(rules.limits).sort()).toEqual(paths(limits).sort());
		expect(paths(rules.obligations)).toEqual(paths(adoptionRules.obligations));
		expect(rules.unknown).toHaveLength(adoptionRules.unknown.length);
		const cited = Object.values(adoptionRules.rules).flatMap(({ evidence }) => evidence as string[]);
		const findings = cited.map((text) => text.split(': ')[1]).filter((text) => !/^[GM]\d[GM\d, -]*$/.test(text));
		expect(Object.keys(rules.findings).sort()).toEqual([...new Set(findings)].sort());
		expect(Object.keys(rules.sources)).toEqual(Object.keys(adoptionRules.sources));
	});
});

describe.each(locales)('phrases in %s', (locale: Locale) => {
	it('leave no slot or raw input name in any answer', async () => {
		const phrases = adoptionPhrases(await loadAdoptionWords(locale), locale);
		for (const { groups, conditions } of SUPPLY_ADOPTION_CASES) {
			const { groups: advised, overall } = adviseAdoption(groups, conditions);
			const shown = [phrases.overall(overall), ...phrases.limits()];
			for (const { advice, waitRatio } of advised) {
				shown.push(phrases.span(waitRatio));
				for (const one of Object.values(advice)) {
					expect(phrases.obligations(one)).toHaveLength(one.obligations.length);
					shown.push(phrases.basis(adoptionRules.rules[one.rule]), ...phrases.obligations(one));
				}
			}
			for (const text of shown) expect(text).not.toMatch(/\{|undefined|Infinity|∞|NaN/);
		}
	});

	it('have every plural form the language needs', async () => {
		const { counts } = await loadInspectorWords(locale);
		const needed = [...new Intl.PluralRules(locale).resolvedOptions().pluralCategories].sort();
		for (const [name, forms] of Object.entries(counts)) expect(Object.keys(forms).sort(), name).toEqual(needed);
	});

	it('leave no slot in any inspector text', async () => {
		const phrases = inspectorPhrases(await loadInspectorWords(locale), locale);
		for (const fixture of Object.values(SUPPLY_FIXTURES))
			for (const frame of pictureFrames(fixture)) {
				const shown = [phrases.summary(frame), ...frame.cards.map(phrases.cardLabel)];
				for (const text of [...shown, ...frame.changes.flatMap(phrases.changeRow)])
					expect(text).not.toMatch(/\{|undefined|NaN/);
			}
	});
});

it('names the examples as the decision matrix does', () => {
	const titles = new Map(SUPPLY_ADOPTION_CASES.map(({ id, title }) => [id, title]));
	expect(Object.keys(english.examples)).toEqual(SUPPLY_ADOPTION_EXAMPLES.map(({ id }) => id));
	for (const [id, title] of Object.entries(english.examples)) expect(titles.get(id)).toBe(title);
});

it('writes numbers and units the way the language does', async () => {
	const shown = async (locale: Locale) => {
		const adoption = adoptionPhrases(await loadAdoptionWords(locale), locale);
		const inspector = inspectorPhrases(await loadInspectorWords(locale), locale);
		return [adoption.span([4.3, 6.7], adoption.words.spans.ms), inspector.bytes(21_300), inspector.count('reused', 3)];
	};
	expect(await shown('en')).toEqual(['4.3 to 6.7 ms', '21.3 KB', '3 copies reused']);
	expect(await shown('de')).toEqual(['4,3 bis 6,7 ms', '21,3 KB', '3 Kopien wiederverwendet']);
	expect(await shown('ru')).toEqual(['от 4,3 до 6,7 мс', '21,3 КБ', 'Повторно использованы 3 копии']);
});

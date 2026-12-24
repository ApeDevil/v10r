import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { locales } from './runtime';

/** The message-format plugin prints ICU syntax as text; a plural is a variant message. */
const ICU_SYNTAX = /\{\s*\w+\s*,\s*(?:plural|select|selectordinal)\s*,/;

interface VariantMessage {
	declarations?: string | string[];
	match: Record<string, string>;
}

function problemsOf(message: unknown, locale: string): string[] {
	if (typeof message === 'string') return ICU_SYNTAX.test(message) ? ['ICU syntax'] : [];
	const required = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
	return (message as VariantMessage[]).flatMap(({ declarations = [], match }) => {
		const texts = Object.values(match);
		const icu = texts.some((text) => ICU_SYNTAX.test(text)) ? ['ICU syntax'] : [];
		const plurals = [declarations].flat().flatMap((line) => line.match(/^local (\w+)\s*=.*:\s*plural/)?.[1] ?? []);
		const arms = Object.keys(match).map((arm) =>
			Object.fromEntries(arm.split(',').map((part) => part.split('=').map((side) => side.trim()))),
		);
		const missing = plurals.flatMap((name) =>
			arms.some((arm) => arm[name] === '*')
				? []
				: required.filter((category) => !arms.some((arm) => arm[name] === category)),
		);
		return [...icu, ...missing.map((category) => `no '${category}' form`)];
	});
}

const counted = (...categories: string[]) => [
	{
		declarations: ['input count', 'local countPlural = count: plural'],
		selectors: ['countPlural'],
		match: Object.fromEntries(categories.map((category) => [`countPlural=${category}`, `{count} ${category}`])),
	},
];

describe('plural rules', () => {
	it.each([
		['en', counted('one', 'other'), []],
		['ru', counted('one', 'other'), ["no 'few' form", "no 'many' form"]],
		['ru', counted('one', 'few', 'many', 'other'), []],
		['ru', counted('one', '*'), []],
		['en', '{count, plural, one {# item} other {# items}}', ['ICU syntax']],
		['en', 'Hello {name}', []],
	])('finds in a %s message %j: %j', (locale, message, problems) => {
		expect(problemsOf(message, locale)).toEqual(problems);
	});
});

it.each(locales)('every %s message prints and counts correctly', (locale) => {
	const messages: Record<string, unknown> = JSON.parse(
		readFileSync(join(process.cwd(), 'messages', `${locale}.json`), 'utf8'),
	);
	const wrong = Object.entries(messages).flatMap(([key, message]) =>
		key === '$schema' ? [] : problemsOf(message, locale).map((problem) => `${key}: ${problem}`),
	);
	expect(wrong).toEqual([]);
});

import { describe, expect, it } from 'vitest';
import { type TranslationMap, tc } from './translate';

describe('tc', () => {
	it.each<[string, TranslationMap | null | undefined, 'en' | 'de' | 'ru', string]>([
		['Science', { de: 'Wissenschaft' }, 'de', 'Wissenschaft'],
		['Science', { de: 'Wissenschaft' }, 'ru', 'Science'],
		['Science', { de: '' }, 'de', 'Science'],
		['Science', null, 'de', 'Science'],
		['', { de: '', ru: 'Наука' }, 'de', 'Наука'],
		['', { ru: 'Наука' }, 'en', ''],
		['', undefined, 'ru', ''],
	])('reads %j with %j for %s as %j', (source, i18n, requested, shown) => {
		expect(tc(source, i18n, requested)).toBe(shown);
	});
});

import type { Locale } from '#lib/i18n/index.ts';

export type TranslatedLocale = Exclude<Locale, 'en'>;

/** Translations by the exact English sentence, so a changed sentence shows English until it is translated again. */
export type DoctrineCatalogue = Readonly<Record<string, Readonly<Record<TranslatedLocale, string>>>>;

/** The catalogue in one locale, for words a page's script looks up itself; empty for English. */
export function catalogueTerms(catalogue: DoctrineCatalogue, locale: Locale): Record<string, string> {
	if (locale === 'en') return {};
	return Object.fromEntries(Object.entries(catalogue).map(([english, translation]) => [english, translation[locale]]));
}

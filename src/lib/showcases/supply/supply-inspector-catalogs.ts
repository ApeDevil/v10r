import type { Locale } from '#lib/i18n/index.ts';
import type { SupplyInspectorWords } from './supply-inspector-words.ts';

const CATALOGS: Record<Locale, () => Promise<{ default: SupplyInspectorWords }>> = {
	en: () => import('./supply-inspector-words.en.json'),
	de: () => import('./supply-inspector-words.de.json'),
	ru: () => import('./supply-inspector-words.ru.json'),
};

export const loadInspectorWords = async (locale: Locale) => (await CATALOGS[locale]()).default;

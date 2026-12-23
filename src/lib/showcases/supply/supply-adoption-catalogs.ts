import type { Locale } from '#lib/i18n/index.ts';
import type { SupplyAdoptionWords } from './supply-adoption-words.ts';

const CATALOGS: Record<Locale, () => Promise<{ default: SupplyAdoptionWords }>> = {
	en: () => import('./supply-adoption-words.en.json'),
	de: () => import('./supply-adoption-words.de.json'),
	ru: () => import('./supply-adoption-words.ru.json'),
};

export const loadAdoptionWords = async (locale: Locale) => (await CATALOGS[locale]()).default;

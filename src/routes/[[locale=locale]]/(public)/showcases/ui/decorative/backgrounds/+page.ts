import { baseLocale, locales } from '#lib/i18n/index.ts';

export const entries = () => locales.map((locale) => ({ locale: locale === baseLocale ? undefined : locale }));

export const load = () => ({ title: 'Backgrounds - Decorative - UI Showcase' });

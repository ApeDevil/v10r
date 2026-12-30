import { formatDate } from '#lib/i18n/index.ts';

export const dayText = (date: string, locale: string) =>
	formatDate(new Date(date), locale, { dateStyle: 'medium', timeZone: 'UTC' });

import { error } from '@sveltejs/kit';
import { formatDate } from '#lib/i18n/index.ts';
import { filledCopy } from '#lib/i18n/resolved-copy.ts';
import { editionReport } from '#lib/server/trends/index.ts';
import { trendsCopy } from '../page-copy.ts';

export const load = ({ params, locals: { locale } }) => {
	const report = editionReport(params.edition);
	if (!report) throw error(404, 'Edition not found');
	const copy = trendsCopy(locale);
	const date = formatDate(new Date(report.date), locale, { dateStyle: 'long', timeZone: 'UTC' });
	return { title: filledCopy(copy.editionTitle, { date }), copy, report };
};

import { trendOutlook } from '#lib/server/trends/index.ts';
import { trendsCopy } from './page-copy.ts';

export const load = ({ locals: { locale } }) => {
	const copy = trendsCopy(locale);
	return { title: copy.title, copy, outlook: trendOutlook() };
};

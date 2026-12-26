import { deLocalizeHref, getLocale } from '#lib/i18n/index.ts';
import { patternsShownAt } from '#lib/server/patterns/index.ts';
import { showcaseSummary } from '#lib/server/showcases/head-copy/index.ts';
import { showcaseHead } from '#lib/server/showcases/heads/index.ts';

export const load = ({ url }) => {
	const pathname = deLocalizeHref(url.pathname);
	const head = showcaseHead(pathname, getLocale());
	return {
		patternsShown: patternsShownAt(pathname),
		showcaseHead: head,
		...(head && { title: showcaseSummary(pathname, getLocale())?.title }),
	};
};

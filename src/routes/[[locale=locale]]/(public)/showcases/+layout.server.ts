import { deLocalizeHref } from '#lib/i18n/index.ts';
import { patternsShownAt } from '#lib/server/patterns/index.ts';
import { showcaseHead, showcasePageTitle } from '#lib/server/showcases/heads/index.ts';

export const load = ({ url, locals }) => {
	const pathname = deLocalizeHref(url.pathname);
	const head = showcaseHead(pathname, locals.locale);
	return {
		patternsShown: patternsShownAt(pathname),
		showcaseHead: head,
		...(head && { title: showcasePageTitle(head) }),
	};
};

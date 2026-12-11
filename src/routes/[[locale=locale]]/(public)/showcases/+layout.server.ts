import { deLocalizeHref } from '#lib/i18n/index.ts';
import { patternsShownAt } from '#lib/server/patterns/index.ts';

export const load = ({ url }) => ({ patternsShown: patternsShownAt(deLocalizeHref(url.pathname)) });

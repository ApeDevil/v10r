import { deLocalizeHref } from '#lib/i18n/index.ts';
import { patternsShownAt } from '#lib/server/patterns/index.ts';

/** The records citing this page as their showcase, derived from the registry (see `shown-at.ts`). */
export const load = ({ url }) => ({ patternsShown: patternsShownAt(deLocalizeHref(url.pathname)) });

import { getLocale } from '#lib/i18n/index.ts';
import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';
import { showcaseSummary } from '#lib/server/showcases/head-copy/index.ts';

export interface PageSummary {
	readonly title: string;
	readonly description: string;
}

/** Pages that no showcase head describes, or that share one. */
const PAGES_OUTSIDE_CARDS: Readonly<Record<string, { title: LabelFn; description: LabelFn }>> = {
	'/': { title: m.nav_home, description: m.home_hero_summary },
	'/3d/view': { title: m.showcase_3d_viewer_title, description: m.showcase_3d_viewer_description },
	'/showcases/supply/desk/eager': { title: m.showcase_supply_title, description: m.showcase_supply_eager_summary },
	'/showcases/supply/desk/adaptive': {
		title: m.showcase_supply_title,
		description: m.showcase_supply_adaptive_summary,
	},
};

/** The title and description of a page by its address without a language, in the language of the request. */
export function pageSummary(path: string): PageSummary | null {
	const page = PAGES_OUTSIDE_CARDS[path];
	return page ? { title: page.title(), description: page.description() } : showcaseSummary(path, getLocale());
}

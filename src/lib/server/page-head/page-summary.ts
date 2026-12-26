import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';
import { type ShowcaseSublink, showcases } from '#lib/showcases/catalog/registry.ts';

export interface PageSummary {
	readonly title: string;
	readonly description: string;
}

/** What a page is about, where neither its server-drawn header nor its showcase card says it. */
const OWN_DESCRIPTIONS: Readonly<Record<string, LabelFn>> = {
	'/showcases/ui/components/primitives': m.showcase_ui_primitives_summary,
	'/showcases/ui/components/composites': m.showcase_ui_composites_summary,
	'/showcases/ui/layouts': m.showcase_ui_layouts_summary,
	'/showcases/ui/tables': m.showcase_ui_tables_summary,
	'/showcases/ui/menus': m.showcase_ui_menus_summary,
	'/showcases/ui/cards': m.showcase_ui_cards_summary,
	'/showcases/ui/splits/resizable': m.showcase_ui_splits_resizable_summary,
	'/showcases/ui/splits/reorderable': m.showcase_ui_splits_reorderable_summary,
	'/showcases/ui/dock': m.showcase_ui_dock_summary,
	'/showcases/ui/decorative/ornaments': m.showcase_ui_decorative_ornaments_summary,
	'/showcases/ui/decorative/backgrounds': m.showcase_ui_decorative_backgrounds_summary,
	'/showcases/ui/typography': m.showcase_ui_typography_summary,
	'/showcases/ui/tokens': m.showcase_ui_tokens_summary,
	'/showcases/3d/static-scene': m.showcase_3d_static_description,
	'/showcases/3d/animated-scene': m.showcase_3d_animated_description,
	'/showcases/3d/compose': m.showcase_3d_compose_description,
	'/showcases/3d/produce': m.showcase_3d_produce_description,
	'/showcases/3d/mcp': m.showcase_3d_mcp_description,
};

/** Pages outside the showcase cards that need words of their own. */
const PAGES_OUTSIDE_CARDS: Readonly<Record<string, { title: LabelFn; description: LabelFn }>> = {
	'/': { title: m.nav_home, description: m.home_hero_summary },
	'/3d/view': { title: m.showcase_3d_viewer_title, description: m.showcase_3d_viewer_description },
	'/showcases/supply/desk/eager': { title: m.showcase_supply_title, description: m.showcase_supply_eager_summary },
	'/showcases/supply/desk/adaptive': {
		title: m.showcase_supply_title,
		description: m.showcase_supply_adaptive_summary,
	},
};

function trailTo(sublinks: readonly ShowcaseSublink[], path: string): string[] | null {
	for (const sublink of sublinks) {
		if (sublink.href === path) return [sublink.label()];
		const deeper = trailTo(sublink.children ?? [], path);
		if (deeper) return [sublink.label(), ...deeper];
	}
	return null;
}

function showcaseSummary(path: string): PageSummary | null {
	for (const card of showcases) {
		if (card.href === path) return { title: card.title(), description: card.description() };
		const trail = trailTo(card.sublinks ?? [], path);
		if (!trail) continue;
		const title = [...trail].reverse().concat(card.title()).join(' - ');
		return { title, description: OWN_DESCRIPTIONS[path]?.() ?? `${trail.join(', ')}. ${card.description()}` };
	}
	return null;
}

/** The title and description of a page by its address without a language, in the language of the request. */
export function pageSummary(path: string): PageSummary | null {
	const page = PAGES_OUTSIDE_CARDS[path];
	return page ? { title: page.title(), description: page.description() } : showcaseSummary(path);
}

/** A showcase's own sentence; its pages share it in the header their layout draws. */
export function isCardDescription(text: string): boolean {
	return showcases.some((card) => card.description() === text);
}

import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import * as m from '#lib/paraglide/messages.js';
import { groupByDomain, showcaseDirectory, showcaseDomains } from '#lib/showcases/catalog/directory.ts';
import { studioAreaHref, studioAreas, studioModeHref } from '#lib/studio/catalog.ts';
import { groupWorkflowsByCategory, workflowHref } from '#lib/workflows/catalog.ts';
import { adminNavGroups } from './admin';
import { disciplines } from './disciplines';
import type { LabelFn, NavChild, NavItem } from './types';

/** The admin sidebar group a curated dropdown entry belongs to (a hub href matches its section's pages). */
function adminGroupOf(href: string): LabelFn | undefined {
	return adminNavGroups.find((group) =>
		group.items.some((item) => item.href === href || item.href.startsWith(`${href}/`)),
	)?.label;
}

function adminChild(href: string, label: LabelFn): NavChild {
	return { href, label, group: adminGroupOf(href) };
}

/**
 * Navigation registry — the single source of truth for sidebar nav.
 *
 * Rules:
 *   - Array order = display order
 *   - Only routes with +page.svelte get listed
 *   - Deep routes (level 3+) are reached via hub page cards, not here
 *   - Adding a route? Add one entry to the appropriate children[]
 *   - `label` is a Paraglide message function; consumers call `item.label()` at render time
 */
export const adminNavItem: NavItem = {
	href: '/admin',
	label: m.nav_admin,
	icon: 'i-lucide-shield',
	// A curated hub-level subset (admin.ts is the full registry) — the group
	// labels are the sidebar's, so the dropdown reads as the same six directions.
	children: [
		adminChild('/admin/db', m.nav_admin_db),
		adminChild('/admin/analytics', m.nav_admin_analytics),
		adminChild('/admin/perf', m.nav_admin_perf),
		adminChild('/admin/audit', m.nav_admin_audit),
		adminChild('/admin/users', m.nav_admin_users),
		adminChild('/admin/ai', m.nav_admin_ai),
		adminChild('/admin/jobs', m.nav_admin_jobs),
		adminChild('/admin/notifications', m.nav_admin_notifications),
		adminChild('/admin/cache', m.nav_admin_cache),
	],
};

/** Linked from the footer, not the menu: search and the assistant still read it. */
export const blogNavItem: NavItem = { href: '/blog', label: m.nav_blog, icon: 'i-lucide-newspaper' };

export const navItems: NavItem[] = [
	{
		href: '/',
		label: m.nav_home,
		icon: 'i-lucide-home',
		keywords: ['Velociraptor', 'v10r'],
	},
	{
		href: '/docs/pattern-library',
		label: m.nav_patterns,
		icon: 'i-lucide-library',
		keywords: ['Pattern Library'],
	},
	{
		href: '/showcases',
		label: m.nav_showcases,
		icon: 'i-lucide-view',
		children: groupByDomain(showcaseDirectory).flatMap(({ domain, cards }) =>
			cards.map((card) => ({ href: card.href, label: card.title, group: domain.label })),
		),
		menu: showcaseDomains.map((domain) => ({ href: `/showcases#${domain.id}`, label: domain.label })),
	},
	{
		href: '/foundation',
		label: m.nav_foundation,
		icon: 'i-lucide-compass',
		children: disciplines,
	},
	{
		href: '/workflows',
		label: m.nav_workflows,
		icon: 'i-lucide-workflow',
		children: groupWorkflowsByCategory().flatMap(({ category, cards }) =>
			cards.map((card) => ({
				href: workflowHref(card),
				label: card.title,
				group: category.label,
				keywords: card.keywords,
			})),
		),
	},
	{
		href: '/studio',
		label: m.nav_studio,
		icon: 'i-lucide-shapes',
		children: studioAreas.flatMap((area) => [
			{ href: studioAreaHref(area), label: m.studio_area_overview, group: area.title },
			...area.modes.map((mode) => ({ href: studioModeHref(area, mode), label: mode.label, group: area.title })),
		]),
	},
	{
		href: '/trends',
		label: m.nav_trends,
		icon: 'i-lucide-telescope',
	},
	{
		href: '/docs',
		label: m.nav_docs,
		icon: 'i-lucide-book-open',
		children: DOCS_SECTIONS.filter((section) => section.href !== '/docs/pattern-library').map((section) => ({
			href: section.href,
			label: section.title,
		})),
	},
];

/** The entry a path belongs to: the one whose own or child address is the longest match, so `/docs/pattern-library` is not also Docs. */
export function activeNavHref(path: string, items: readonly NavItem[] = navItems): string | undefined {
	let best: { href: string; length: number } | undefined;
	for (const item of items)
		for (const root of [item.href, ...(item.children ?? []).map((child) => child.href)]) {
			const covers = path === root || (root !== '/' && path.startsWith(`${root}/`));
			if (covers && root.length > (best?.length ?? 0)) best = { href: item.href, length: root.length };
		}
	return best?.href;
}

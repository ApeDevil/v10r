import { DOCS_SECTIONS } from '#lib/docs/sections.ts';
import * as m from '#lib/paraglide/messages.js';
import { groupByDomain } from '#lib/showcases/catalog/registry.ts';
import { studioAreaHref, studioAreas, studioModeHref } from '#lib/studio/catalog.ts';
import { groupWorkflowsByCategory, workflowHref } from '#lib/workflows/catalog.ts';
import { adminNavGroups } from './admin';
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
	group: m.nav_admin,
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

export const navItems: NavItem[] = [
	{
		href: '/',
		label: m.nav_home,
		group: m.nav_group_start,
		icon: 'i-lucide-home',
		keywords: ['Velociraptor', 'v10r'],
	},
	{
		href: '/showcases',
		label: m.nav_showcases,
		group: m.nav_group_start,
		icon: 'i-lucide-view',
		// Derived from the showcase registry, in the hub's domain order, so the
		// dropdown can never drift from the hub.
		children: groupByDomain().flatMap(({ domain, cards }) =>
			cards.map((card) => ({ href: card.href, label: card.title, group: domain.label })),
		),
	},
	{
		href: '/ontology',
		label: m.nav_ontology,
		group: m.nav_group_method,
		icon: 'i-lucide-layers',
		keywords: ['Atlas', 'Pattern Explorer', 'graph'],
	},
	{
		href: '/code-garden',
		label: m.nav_code_garden,
		group: m.nav_group_method,
		icon: 'i-lucide-sprout',
		// One page, like the Ontology and Cost Efficiency: its perspectives are the page's own tabs,
		// and no keywords, since every byte of this list loads on every page.
	},
	{
		href: '/ced',
		label: m.nav_ced,
		group: m.nav_group_method,
		icon: 'i-lucide-coins',
		// One page, like the Ontology: its sections are the page's own contents list, not nav rows,
		// which keeps their labels out of the shell every page loads.
		keywords: ['CED', 'FinOps'],
	},
	{
		href: '/scalability',
		label: m.nav_scalability,
		group: m.nav_group_method,
		icon: 'i-lucide-expand',
		// One page with its own perspective tabs, like Cost Efficiency: no keywords, since every byte
		// of this list loads on every page.
	},
	{
		href: '/assurance',
		label: m.nav_assurance,
		group: m.nav_group_method,
		icon: 'i-lucide-shield-check',
	},
	{
		href: '/workflows',
		label: m.nav_workflows,
		group: m.nav_group_build,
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
		group: m.nav_group_build,
		icon: 'i-lucide-shapes',
		children: studioAreas.flatMap((area) => [
			{ href: studioAreaHref(area), label: m.studio_area_overview, group: area.title },
			...area.modes.map((mode) => ({ href: studioModeHref(area, mode), label: mode.label, group: area.title })),
		]),
	},
	{
		href: '/docs',
		label: m.nav_docs,
		group: m.nav_group_build,
		icon: 'i-lucide-book-open',
		children: DOCS_SECTIONS.map((section) => ({ href: section.href, label: section.title })),
	},
	{
		href: '/blog',
		label: m.nav_blog,
		group: m.nav_group_news,
		icon: 'i-lucide-newspaper',
	},
];

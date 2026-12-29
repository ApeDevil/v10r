import * as m from '#lib/paraglide/messages.js';
import type { LabelFn, SectionTab } from './types';

/**
 * Admin navigation registry — the single source of truth for the admin
 * sidebar AND the AI section tabs. Neither may carry its own inline array.
 *
 * Rules:
 *   - Array order = display order
 *   - Every admin +page.svelte belongs to exactly one group (redirect-only
 *     hubs like /admin and /admin/db excluded; detail routes like
 *     /admin/feedback/[id] are reached from their list page)
 *   - `label` is a Paraglide message function; consumers call it at render time
 *
 * The top-nav dropdown (`nav.ts` adminNavItem) stays a deliberately curated
 * hub-level subset — do not mirror this registry into it entry by entry.
 */

export interface AdminNavItem {
	label: LabelFn;
	href: string;
	icon: string;
}

export interface AdminNavGroup {
	label: LabelFn;
	items: AdminNavItem[];
}

export const adminNavGroups: AdminNavGroup[] = [
	{
		label: m.admin_nav_group_observe,
		items: [
			{ label: m.admin_nav_database, href: '/admin/db', icon: 'i-lucide-database' },
			{ label: m.admin_nav_analytics, href: '/admin/analytics', icon: 'i-lucide-bar-chart-2' },
			{ label: m.admin_nav_perf, href: '/admin/perf', icon: 'i-lucide-gauge' },
			{ label: m.admin_nav_audit, href: '/admin/audit', icon: 'i-lucide-shield-check' },
		],
	},
	{
		label: m.admin_nav_group_manage,
		items: [{ label: m.admin_nav_users, href: '/admin/users', icon: 'i-lucide-users' }],
	},
	{
		label: m.admin_nav_group_access,
		items: [
			{ label: m.admin_nav_authors, href: '/admin/access/authors', icon: 'i-lucide-feather' },
			{ label: m.admin_nav_requests, href: '/admin/access/requests', icon: 'i-lucide-inbox' },
		],
	},
	{
		label: m.admin_nav_group_content,
		items: [
			{ label: m.admin_nav_posts, href: '/admin/content/posts', icon: 'i-lucide-file-text' },
			{ label: m.admin_nav_tags, href: '/admin/content/tags', icon: 'i-lucide-tag' },
			{ label: m.admin_nav_comments, href: '/admin/content/comments', icon: 'i-lucide-messages-square' },
			{ label: m.admin_nav_feedback, href: '/admin/feedback', icon: 'i-lucide-message-square' },
			{ label: m.admin_nav_tribe, href: '/admin/tribe', icon: 'i-lucide-flag' },
		],
	},
	{
		label: m.admin_nav_group_ai,
		items: [
			{ label: m.admin_nav_ai_overview, href: '/admin/ai/overview', icon: 'i-lucide-gauge' },
			{ label: m.admin_nav_ai_models, href: '/admin/ai/models', icon: 'i-lucide-cpu' },
			{ label: m.admin_nav_ai_usage, href: '/admin/ai/usage', icon: 'i-lucide-bar-chart-2' },
			{ label: m.admin_nav_ai_cost, href: '/admin/ai/cost', icon: 'i-lucide-receipt' },
			{ label: m.admin_nav_ai_retrieval, href: '/admin/ai/retrieval', icon: 'i-lucide-book-marked' },
			{ label: m.admin_nav_ai_tools, href: '/admin/ai/tools', icon: 'i-lucide-wrench' },
			{ label: m.admin_nav_ai_peers, href: '/admin/ai/peers', icon: 'i-lucide-plug' },
		],
	},
	{
		label: m.admin_nav_group_system,
		items: [
			{ label: m.admin_nav_jobs, href: '/admin/jobs', icon: 'i-lucide-clock' },
			{ label: m.admin_nav_notifications, href: '/admin/notifications', icon: 'i-lucide-bell' },
			{ label: m.admin_nav_cache, href: '/admin/cache', icon: 'i-lucide-hard-drive' },
			{ label: m.admin_nav_mcp, href: '/admin/mcp', icon: 'i-lucide-plug-zap' },
			{ label: m.admin_nav_mcp_usage, href: '/admin/mcp/usage', icon: 'i-lucide-activity' },
			{ label: m.admin_nav_name_check, href: '/admin/name-check', icon: 'i-lucide-search-check' },
		],
	},
];

const groupItems = (label: LabelFn): AdminNavItem[] => adminNavGroups.find((g) => g.label === label)?.items ?? [];
const item = (href: string): AdminNavItem => {
	const found = adminNavGroups.flatMap((g) => g.items).find((i) => i.href === href);
	if (!found) throw new Error(`admin nav: no item ${href}`);
	return found;
};

/**
 * Each admin section's tab strip, keyed by the section's root. A section whose pages are sidebar
 * items (AI, access, MCP) takes its tabs from those items, so the two cannot drift; a section that
 * is ONE sidebar item with views inside it (database, analytics) declares its views here. Layouts
 * render these; none keeps its own list.
 */
export const adminSectionTabs = {
	'/admin/ai': groupItems(m.admin_nav_group_ai),
	'/admin/access': groupItems(m.admin_nav_group_access),
	// The demo view lives at the section root, so its tab is exact (`/admin/mcp` is a prefix of usage).
	'/admin/mcp': [{ ...item('/admin/mcp'), exact: true }, item('/admin/mcp/usage')],
	'/admin/db': [
		{ href: '/admin/db/observe', label: m.admin_db_tab_observe },
		{ href: '/admin/db/mirror', label: m.admin_db_tab_mirror },
		{ href: '/admin/db/runs', label: m.admin_db_tab_runs },
	],
	'/admin/analytics': [
		{ href: '/admin/analytics/human', label: m.admin_analytics_tab_human },
		{ href: '/admin/analytics/bots', label: m.admin_analytics_tab_bots },
		{ href: '/admin/analytics/crawlers', label: m.admin_analytics_tab_crawlers },
	],
} satisfies Record<string, SectionTab[]>;

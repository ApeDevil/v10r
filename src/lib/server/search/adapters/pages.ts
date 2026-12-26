/**
 * Page adapter — turns the nav registry into searchable `page` records.
 *
 * Nav labels are genuinely localized (Paraglide), so these are NOT fallback
 * records. Only PUBLIC pages are indexed: `/account/*` and `/admin/*` are excluded
 * so anonymous search never reveals their existence.
 */

import type { Locale } from '#lib/i18n/index.ts';
import { blogNavItem, navItems } from '#lib/nav/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { searchRecordId } from '#lib/search/resource-key.ts';
import type { SearchRecord } from '#lib/search/types.ts';
import { REDIRECT_HREFS } from './_redirects';

function isPublic(href: string): boolean {
	return !href.startsWith('/account') && !href.startsWith('/admin');
}

export function pageRecords(locale: Locale): SearchRecord[] {
	const out: SearchRecord[] = [];
	const seen = new Set<string>();

	const push = (href: string, title: string, icon: string, breadcrumb: string[], keywords?: readonly string[]) => {
		if (REDIRECT_HREFS.has(href) || seen.has(href) || !isPublic(href)) return;
		seen.add(href);
		out.push({
			id: searchRecordId('page', locale, href),
			surface: 'page',
			locale,
			localeFallback: false,
			title,
			path: href,
			anchor: null,
			breadcrumb,
			icon,
			authScope: 'public',
			...(keywords?.length ? { keywords: [...keywords] } : {}),
		});
	};

	for (const item of [...navItems, blogNavItem]) {
		push(item.href, item.label(), item.icon, [], item.keywords);
		if (item.children) {
			// The child's group (a showcase domain, a workflow category, a Studio area) joins the
			// trail, so "office workflows" or "architecture engineering" finds the pages under it.
			for (const child of item.children) {
				const trail = child.group ? [item.label(), child.group()] : [item.label()];
				push(child.href, child.label(), child.icon ?? item.icon, trail, child.keywords);
			}
		}
	}

	// Public pages not in the nav registry.
	push('/tour', m.tour_title({}, { locale }), 'i-lucide-compass', []);
	push(
		'/use-with-your-agent',
		m.agent_start_title({}, { locale }),
		'i-lucide-bot',
		[],
		['mcp', 'claude code', 'codex'],
	);
	push('/auth/login', m.nav_log_in(), 'i-lucide-key', []);

	return out;
}

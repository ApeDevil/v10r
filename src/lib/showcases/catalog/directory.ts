import type { LabelFn } from '../../nav/types';
import * as m from '../../paraglide/messages.js';

/** Top-level capability grouping of the showcase cards (hub sections, home grid).
 *  Named "domain" — `sections.ts` already owns "section" for in-page anchors, and
 *  the catalog projection's `ResourceKind` uses "domain" for exactly this level. */
export type ShowcaseDomainId = 'frontend' | 'backend' | 'data' | 'ai' | 'security';

export interface ShowcaseDomainMeta {
	id: ShowcaseDomainId;
	label: LabelFn;
	icon: string;
}

/** Ordered domain list — hub section order and home-grid grouping follow this. */
export const showcaseDomains: ShowcaseDomainMeta[] = [
	{ id: 'frontend', label: m.showcase_domain_frontend, icon: 'i-lucide-layout' },
	{ id: 'backend', label: m.showcase_domain_backend, icon: 'i-lucide-server' },
	{ id: 'data', label: m.showcase_domain_data, icon: 'i-lucide-database' },
	{ id: 'ai', label: m.showcase_domain_ai, icon: 'i-lucide-sparkles' },
	{ id: 'security', label: m.showcase_domain_security, icon: 'i-lucide-shield' },
];

interface ShowcaseEntry {
	href: `/showcases/${string}`;
	title: LabelFn;
	domain: ShowcaseDomainId;
}

export const showcaseDirectory = [
	{ href: '/showcases/shell', title: m.showcase_shell_title, domain: 'frontend' },
	{ href: '/showcases/ui', title: m.showcase_ui_title, domain: 'frontend' },
	{ href: '/showcases/forms', title: m.showcase_forms_title, domain: 'frontend' },
	{ href: '/showcases/viz', title: m.showcase_viz_title, domain: 'frontend' },
	{ href: '/showcases/3d', title: m.showcase_3d_title, domain: 'frontend' },
	{ href: '/showcases/desk', title: m.showcase_desk_title, domain: 'frontend' },
	{ href: '/showcases/supply', title: m.showcase_supply_title, domain: 'frontend' },
	{ href: '/showcases/i18n', title: m.showcase_i18n_title, domain: 'frontend' },
	{ href: '/showcases/pwa', title: m.showcase_pwa_title, domain: 'frontend' },
	{ href: '/showcases/wasm', title: m.showcase_wasm_title, domain: 'frontend' },
	{ href: '/showcases/read-aloud', title: m.showcase_read_aloud_title, domain: 'frontend' },
	{ href: '/showcases/voice-input', title: m.showcase_voice_input_title, domain: 'frontend' },
	{ href: '/showcases/tribe', title: m.showcase_tribe_title, domain: 'frontend' },
	{ href: '/showcases/cycle', title: m.showcase_cycle_title, domain: 'backend' },
	{ href: '/showcases/jobs', title: m.showcase_jobs_title, domain: 'backend' },
	{ href: '/showcases/workers', title: m.showcase_workers_title, domain: 'backend' },
	{ href: '/showcases/allowances', title: m.showcase_allowances_title, domain: 'backend' },
	{ href: '/showcases/notifications', title: m.showcase_notifications_title, domain: 'backend' },
	{ href: '/showcases/db', title: m.showcase_db_title, domain: 'data' },
	{ href: '/showcases/analytics', title: m.showcase_analytics_title, domain: 'data' },
	{ href: '/showcases/velocity', title: m.showcase_velocity_title, domain: 'backend' },
	{ href: '/showcases/name-check', title: m.showcase_name_check_title, domain: 'backend' },
	{ href: '/showcases/lexicon', title: m.showcase_lexicon_title, domain: 'data' },
	{ href: '/showcases/dynamic-attributes', title: m.showcase_dynamic_attributes_title, domain: 'frontend' },
	{ href: '/showcases/external-service', title: m.showcase_external_service_title, domain: 'backend' },
	{ href: '/showcases/payment-walkthrough', title: m.showcase_payment_title, domain: 'backend' },
	{ href: '/showcases/observability', title: m.showcase_observability_title, domain: 'data' },
	{ href: '/showcases/ai', title: m.showcase_ai_title, domain: 'ai' },
	{ href: '/showcases/toolkits', title: m.showcase_toolkits_title, domain: 'ai' },
	{ href: '/showcases/mcp', title: m.showcase_mcp_title, domain: 'ai' },
	{ href: '/showcases/interop', title: m.showcase_interop_title, domain: 'ai' },
	{ href: '/showcases/ax', title: m.showcase_ax_title, domain: 'ai' },
	{ href: '/showcases/auth', title: m.showcase_auth_title, domain: 'security' },
	{ href: '/showcases/cross-device', title: m.showcase_cross_device_title, domain: 'security' },
	{ href: '/showcases/account-setup', title: m.showcase_account_setup_title, domain: 'security' },
	{ href: '/showcases/crossings', title: m.showcase_crossings_title, domain: 'security' },
	{ href: '/showcases/open-source', title: m.showcase_open_source_title, domain: 'security' },
	{ href: '/showcases/abuse', title: m.showcase_abuse_title, domain: 'security' },
	{ href: '/showcases/privacy', title: m.showcase_privacy_title, domain: 'security' },
	{ href: '/showcases/admin', title: m.showcase_admin_title, domain: 'security' },
] as const satisfies readonly ShowcaseEntry[];

export type ShowcaseHref = (typeof showcaseDirectory)[number]['href'];

export function groupByDomain<Entry extends { domain: ShowcaseDomainId }>(
	entries: readonly Entry[],
): { domain: ShowcaseDomainMeta; cards: Entry[] }[] {
	return showcaseDomains.map((domain) => ({
		domain,
		cards: entries.filter((entry) => entry.domain === domain.id),
	}));
}

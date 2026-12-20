import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

const WORDS = {
	title: m.admin_crawlers_title,
	subtitle: m.admin_crawlers_subtitle,
	why: m.admin_crawlers_why,
	notConfigured: m.admin_crawlers_not_configured,
	notConfiguredDetail: m.admin_crawlers_not_configured_detail,
	empty: m.admin_crawlers_empty,
	emptyDetail: m.admin_crawlers_empty_detail,
	healthTitle: m.admin_crawlers_health_title,
	healthWindow: m.admin_crawlers_health_window,
	healthCalls: m.admin_crawlers_health_calls,
	healthHours: m.admin_crawlers_health_hours,
	healthFailures: m.admin_crawlers_health_failures,
	read: m.admin_crawlers_source_read,
	refused: m.admin_crawlers_source_refused,
	failed: m.admin_crawlers_source_failed,
	skipped: m.admin_crawlers_source_skipped,
	daysTitle: m.admin_crawlers_days_title,
	daysHelp: m.admin_crawlers_days_help,
	colDay: m.admin_crawlers_col_day,
	colRequests: m.admin_crawlers_col_requests,
	colSampled: m.admin_crawlers_col_sampled,
	colCrawlers: m.admin_crawlers_col_crawlers,
	colBrowserShaped: m.admin_crawlers_col_browser_shaped,
	colFunctions: m.admin_crawlers_col_functions,
	colWave: m.admin_crawlers_col_wave,
	colValue: m.admin_crawlers_col_value,
	colEstimate: m.admin_crawlers_col_estimate,
	colCount: m.admin_crawlers_col_count,
	colShare: m.admin_crawlers_col_share,
	sampledTitle: m.admin_crawlers_sampled_title,
	countedTitle: m.admin_crawlers_counted_title,
	historyTitle: m.admin_crawlers_history_title,
	historyHelp: m.admin_crawlers_history_help,
	colWeek: m.admin_crawlers_col_week,
	colCategory: m.admin_crawlers_col_category,
	unweighted: m.admin_crawlers_unweighted,
} as const;

const SAMPLED = {
	caller: m.admin_crawlers_dim_caller,
	addressFamily: m.admin_crawlers_dim_address_family,
	delivery: m.admin_crawlers_dim_delivery,
	cache: m.admin_crawlers_dim_cache,
	statusClass: m.admin_crawlers_dim_status,
	host: m.admin_crawlers_dim_host,
	edge: m.admin_crawlers_dim_edge,
	browserShapedAgent: m.admin_crawlers_dim_browser_agent,
} as const;

const COUNTED = {
	verifiedBot: m.admin_crawlers_list_verified_bot,
	unverifiedBot: m.admin_crawlers_list_unverified_bot,
	network: m.admin_crawlers_list_network,
	country: m.admin_crawlers_list_country,
	userAgent: m.admin_crawlers_list_user_agent,
	path: m.admin_crawlers_list_path,
	tlsFingerprint: m.admin_crawlers_list_tls,
	firewallAction: m.admin_crawlers_list_firewall,
} as const;

const WAVES = {
	declaredBulk: m.admin_crawlers_wave_declared_bulk,
	readerState: m.admin_crawlers_wave_reader_state,
	conditions: m.admin_crawlers_wave_conditions,
} as const;

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;
type Resolved<T> = { [K in keyof T]: string };

function resolve<T extends Record<string, Message>>(words: T, locale: Locale): Resolved<T> {
	return Object.fromEntries(
		Object.entries(words).map(([key, message]) => [key, message({}, { locale })]),
	) as Resolved<T>;
}

export function crawlerCensusCopy(locale: Locale) {
	return {
		words: resolve(WORDS, locale),
		sampled: resolve(SAMPLED, locale),
		counted: resolve(COUNTED, locale),
		waves: resolve(WAVES, locale),
	};
}

export type CrawlerCensusCopy = ReturnType<typeof crawlerCensusCopy>;

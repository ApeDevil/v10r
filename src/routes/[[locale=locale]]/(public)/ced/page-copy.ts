/**
 * The words of the `/ced` page, resolved in the build for the locale being written. Only
 * `+page.server.ts` imports this, so the page's prose travels in its file's data, once, in one
 * language, instead of in its script in all three: a message called in a component ships every
 * locale's text to every visitor. That is Cost-Efficient Design applied to the page that teaches it
 * (placement: the build; reduction: one language). Components import only the types.
 *
 * A message with a placeholder the browser fills is resolved with the placeholder kept (`{views}`),
 * and the component replaces it.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;
type Messages = Readonly<Record<string, Message>>;
type Resolved<T extends Messages> = { [K in keyof T]: string };

function resolve<T extends Messages>(messages: T, locale: Locale): Resolved<T> {
	return Object.fromEntries(
		Object.entries(messages).map(([key, message]) => [key, message({}, { locale })]),
	) as Resolved<T>;
}

const PAGE = {
	title: m.ced_title,
	description: m.ced_description,
	contentsAria: m.ced_contents_aria,
	credoLabel: m.ced_credo_label,
	purposeAtlas: m.ced_purpose_atlas,
	purposeOneOntology: m.ced_purpose_one_ontology,
	purposeAlwaysOn: m.ced_purpose_always_on,
	openPrinciple: m.ced_open_principle,
	disciplineIntro: m.ced_discipline_intro,
	complexityIntro: m.ced_complexity_intro,
	complexityGrowth: m.ced_complexity_growth,
	complexityMeaning: m.ced_complexity_meaning,
	complexityExample: m.ced_complexity_example,
	complexityDefect: m.ced_complexity_defect,
	complexityNote: m.ced_complexity_note,
	safetyBody: m.ced_safety_body,
	safetyNoGuarantee: m.ced_safety_no_guarantee,
	safetyLink: m.ced_safety_link,
	patternsIntro: m.ced_patterns_intro,
	patternsMaturity: m.ced_patterns_maturity,
	guidanceDocs: m.ced_guidance_docs,
	guidanceMeasure: m.ced_guidance_measure,
	guidanceMeasureIntro: m.ced_guidance_measure_intro,
	toolServe: m.ced_tool_serve,
	toolCrawl: m.ced_tool_crawl,
	toolWorkload: m.ced_tool_workload,
};

/** Shared by the Cost Engineering Lab and the amplification examples. */
const LAB = {
	intro: m.ced_lab_intro,
	inputs: m.ced_lab_inputs,
	demand: m.ced_lab_demand,
	document: m.ced_lab_document,
	assets: m.ced_lab_assets,
	assetKb: m.ced_lab_asset_kb,
	cache: m.ced_lab_cache,
	cpu: m.ced_lab_cpu,
	reset: m.ced_lab_reset,
	deliveryStatic: m.ced_lab_delivery_static,
	deliveryCached: m.ced_lab_delivery_cached,
	deliveryDynamic: m.ced_lab_delivery_dynamic,
	resources: (_: unknown, options: { locale: Locale }) => m.ced_lab_resources({ views: '{views}' }, options),
	unit: m.ced_lab_unit,
	unitInvocations: m.ced_lab_unit_invocations,
	unitCpu: m.ced_lab_unit_cpu,
	unitRequests: m.ced_lab_unit_requests,
	unitTransfer: m.ced_lab_unit_transfer,
	unitOrigin: m.ced_lab_unit_origin,
	zeroInvocations: m.ced_lab_zero_invocations,
	money: m.ced_lab_money,
	total: m.ced_lab_total,
	noPrice: m.ced_lab_no_price,
	omitted: m.ced_lab_omitted,
	assumptions: m.ced_lab_assumptions,
	records: m.ced_lab_records,
	contracts: m.ced_lab_contracts,
};

const AMPLIFICATION = {
	intro: m.ced_amp_intro,
	example: m.ced_amp_example,
	perAsk: m.ced_amp_per_ask,
	month: (_: unknown, options: { locale: Locale }) => m.ced_amp_month({ asks: '{asks}' }, options),
	calls: m.ced_amp_calls,
	cpuMs: m.ced_amp_cpu_ms,
	growth: m.ced_amp_growth,
	addresses: m.ced_amp_addresses,
	advice: m.ced_amp_advice,
	noDefect: m.ced_amp_no_defect,
	heldBy: m.ced_amp_held_by,
	noGate: m.ced_amp_no_gate,
	notForecast: m.ced_amp_not_forecast,
	asks: m.ced_amp_in_asks,
	items: m.ced_amp_in_items,
	cap: m.ced_amp_in_cap,
	itemCpuMs: m.ced_amp_in_item_cpu,
	conditions: m.ced_amp_in_conditions,
	states: m.ced_amp_in_states,
	failing: m.ced_amp_in_failing,
	retries: m.ced_amp_in_retries,
	layers: m.ced_amp_in_layers,
	retryBudget: m.ced_amp_in_retry_budget,
	perMinute: m.ced_amp_in_per_minute,
	instances: m.ced_amp_in_instances,
	instanceLimit: m.ced_amp_in_instance_limit,
	sharedLimit: m.ced_amp_in_shared_limit,
	perDay: m.ced_amp_in_per_day,
	quota: m.ced_amp_in_quota,
};

/** Each amplification example's words: what it shows, its two designs, and the recommendation. */
const EXAMPLES = {
	'fan-out': {
		title: m.ced_amp_fan_out_title,
		body: m.ced_amp_fan_out_body,
		grow: m.ced_amp_fan_out_grow,
		bound: m.ced_amp_fan_out_bound,
		advice: m.ced_amp_fan_out_advice,
	},
	'address-space': {
		title: m.ced_amp_address_space_title,
		body: m.ced_amp_address_space_body,
		grow: m.ced_amp_address_space_grow,
		bound: m.ced_amp_address_space_bound,
		advice: m.ced_amp_address_space_advice,
	},
	retries: {
		title: m.ced_amp_retries_title,
		body: m.ced_amp_retries_body,
		grow: m.ced_amp_retries_grow,
		bound: m.ced_amp_retries_bound,
		advice: m.ced_amp_retries_advice,
	},
	'scale-out': {
		title: m.ced_amp_scale_out_title,
		body: m.ced_amp_scale_out_body,
		grow: m.ced_amp_scale_out_grow,
		bound: m.ced_amp_scale_out_bound,
		advice: m.ced_amp_scale_out_advice,
	},
	quota: {
		title: m.ced_amp_quota_title,
		body: m.ced_amp_quota_body,
		grow: m.ced_amp_quota_grow,
		bound: m.ced_amp_quota_bound,
		advice: m.ced_amp_quota_advice,
	},
};

const LIMITS = {
	intro: m.ced_limits_intro,
	limit: m.ced_limits_limit,
	value: m.ced_limits_value,
	counted: m.ced_limits_counted,
	where: m.ced_limits_where,
	instance: m.ced_limits_instance,
	shared: m.ced_limits_shared,
	render: m.ced_limits_render,
	dynamic: m.ced_limits_dynamic,
	accountTokens: m.ced_limits_account_tokens,
	siteTokens: m.ced_limits_site_tokens,
	outageTokens: m.ced_limits_outage_tokens,
	degrade: m.ced_limits_degrade,
	cap: m.ced_limits_cap,
};

/** The price list's facts the lab names beside its money. */
interface PriceFacts {
	provider: string;
	plan: string;
	region: string;
	checked: string;
}

/** Every word of the page in the locale being built. */
export function cedCopy(prices: PriceFacts, locale: Locale) {
	return {
		page: resolve(PAGE, locale),
		lab: {
			...resolve(LAB, locale),
			moneyIntro: m.ced_lab_money_intro(
				{
					provider: prices.provider,
					plan: prices.plan,
					region: prices.region,
					date: prices.checked,
				},
				{ locale },
			),
		},
		amplification: resolve(AMPLIFICATION, locale),
		examples: Object.fromEntries(Object.entries(EXAMPLES).map(([id, messages]) => [id, resolve(messages, locale)])) as {
			[K in keyof typeof EXAMPLES]: Resolved<(typeof EXAMPLES)[K]>;
		},
		limits: resolve(LIMITS, locale),
	};
}

export type CedCopy = ReturnType<typeof cedCopy>;

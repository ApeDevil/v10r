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
import type { ContractKind, ExposureModeId } from '#lib/ced/exposure.ts';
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
	tabsAria: m.ced_tabs_aria,
	tabsNote: m.ced_tabs_note,
};

/** The words of the six perspectives, drawn in the build (`_perspectives/`). */
const PERSPECTIVES = {
	loopHeading: m.ced_ov_loop_heading,
	loopAria: m.ced_ov_loop_aria,
	feedback: m.ced_ov_feedback,
	answer: m.ced_ov_answer,
	model: m.ced_ov_model,
	modelNote: m.ced_ov_model_note,
	flowIntro: m.ced_flow_intro,
	flowAria: m.ced_flow_aria,
	demand: m.ced_flow_demand,
	demandBody: m.ced_flow_demand_body,
	routing: m.ced_flow_routing,
	routingBody: m.ced_flow_routing_body,
	admission: m.ced_flow_admission,
	admissionBody: m.ced_flow_admission_body,
	delivery: m.ced_flow_delivery,
	staticBody: m.ced_flow_static_body,
	cachedBody: m.ced_flow_cached_body,
	dynamicBody: m.ced_flow_dynamic_body,
	resources: m.ced_flow_resources,
	resCdn: m.ced_flow_res_cdn,
	resFunction: m.ced_flow_res_function,
	resServices: m.ced_flow_res_services,
	resTokens: m.ced_flow_res_tokens,
	value: m.ced_flow_value,
	valueBody: m.ced_flow_value_body,
	before: m.ced_flow_before,
	after: m.ced_flow_after,
	flowFeedback: m.ced_flow_feedback,
	expIntro: m.ced_exp_intro,
	mode: m.ced_exp_mode,
	growth: m.ced_exp_growth,
	records: m.ced_exp_records,
	contracts: m.ced_exp_contracts,
	findings: m.ced_exp_findings,
	noContract: m.ced_exp_no_contract,
	example: m.ced_exp_example,
	fixed: m.ced_exp_fixed,
	accepted: m.ced_exp_accepted,
	open: m.ced_exp_open,
	expLegend: m.ced_exp_legend,
	inventory: m.ced_exp_inventory,
	ctrIntro: m.ced_ctr_intro,
	declared: m.ced_ctr_declared,
	where: m.ced_ctr_where,
	held: m.ced_ctr_held,
	enforced: m.ced_ctr_enforced,
	outside: m.ced_ctr_outside,
	outsideBody: m.ced_ctr_outside_body,
	illustrated: m.ced_ctr_illustrated,
	illustratedBody: m.ced_ctr_illustrated_body,
	evIntro: m.ced_ev_intro,
	kindObserved: m.ced_ev_kind_observed,
	kindLocal: m.ced_ev_kind_local,
	kindAudit: m.ced_ev_kind_audit,
	kindUnknown: m.ced_ev_kind_unknown,
	incident: m.ced_ev_incident,
	period: m.ced_ev_period,
	invocations: m.ced_ev_invocations,
	cpu: m.ced_ev_cpu,
	transfer: m.ced_ev_transfer,
	billed: m.ced_ev_billed,
	crawl: m.ced_ev_crawl,
	walk: m.ced_ev_walk,
	runs: m.ced_ev_runs,
	fnCpu: m.ced_ev_fn_cpu,
	bytes: m.ced_ev_bytes,
	findingsByState: m.ced_ev_findings,
	unknownBody: m.ced_ev_unknown_body,
	source: m.ced_ev_source,
	scale: m.ced_ev_scale,
	adoption: m.ced_ev_adoption,
	kindAdoption: m.ced_ev_kind_adoption,
	adoptionBody: m.ced_ev_adoption_body,
	case: m.ced_ev_case,
	lesson: m.ced_ev_lesson,
	measured: m.ced_ev_measured,
	scope: m.ced_ev_scope,
	labStatic: m.ced_lab_static_note,
};

const MODES = {
	'address-space': m.ced_exp_mode_address_space,
	renders: m.ced_exp_mode_renders,
	'fan-out': m.ced_exp_mode_fan_out,
	retries: m.ced_exp_mode_retries,
	dependencies: m.ced_exp_mode_dependencies,
	'scale-out': m.ced_exp_mode_scale_out,
	'model-consumption': m.ced_exp_mode_model_consumption,
	session: m.ced_exp_mode_session,
	observability: m.ced_exp_mode_observability,
	'per-view': m.ced_exp_mode_per_view,
} satisfies Record<ExposureModeId, Message>;

const KINDS = {
	admission: m.ced_ctr_kind_admission,
	budget: m.ced_ctr_kind_budget,
	rate: m.ced_ctr_kind_rate,
	size: m.ced_ctr_kind_size,
	degradation: m.ced_ctr_kind_degradation,
} satisfies Record<ContractKind, Message>;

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

/** The words of the data movement and computation section, drawn in the build (`_perspectives/Movement.svelte`). */
const MOVEMENT = {
	intro: m.ced_mv_intro,
	lenses: m.ced_mv_lenses,
	records: m.ced_mv_records,
	census: m.ced_mv_census,
	censusNote: m.ced_mv_census_note,
	transfer: m.ced_mv_transfer,
	byteClass: m.ced_mv_class,
	needed: m.ced_mv_needed,
	decoded: m.ced_mv_decoded,
	encoded: m.ced_mv_encoded,
	found: m.ced_mv_found,
	beforeUse: m.ced_mv_before_use,
	noCeiling: m.ced_mv_no_ceiling,
	unknown: m.ced_mv_unknown,
	tradeoffs: m.ced_mv_tradeoffs,
	tradeoff: m.ced_mv_tradeoff,
	movesLess: m.ced_mv_moves_less,
	computesMore: m.ced_mv_computes_more,
	pays: m.ced_mv_pays,
	method: m.ced_mv_method,
};

/** The words of the entitlement and data meaning section, drawn in the build (`_perspectives/Allocation.svelte`). */
const ALLOCATION = {
	intro: m.ced_al_intro,
	records: m.ced_al_records,
	allocation: m.ced_al_allocation,
	allocationNote: m.ced_al_allocation_note,
	operation: m.ced_al_operation,
	open: m.ced_al_open,
	bounded: m.ced_al_bounded,
	refused: m.ced_al_refused,
	questions: m.ced_al_questions,
	answered: m.ced_al_answered,
	never: m.ced_al_never,
	lenses: m.ced_al_lenses,
	changes: m.ced_al_changes,
	changesNote: m.ced_al_changes_note,
	noneDeployed: m.ced_al_none_deployed,
	change: m.ced_al_change,
	before: m.ced_al_before,
	after: m.ced_al_after,
	figure: m.ced_al_figure,
	status: m.ced_al_status,
	measured: m.ced_al_measured,
	estimated: m.ced_al_estimated,
	unknown: m.ced_al_unknown,
	proposed: m.ced_al_proposed,
	implemented: m.ced_al_implemented,
	tested: m.ced_al_tested,
	deployed: m.ced_al_deployed,
	tradeoffs: m.ced_al_tradeoffs,
	choice: m.ced_al_choice,
	saves: m.ced_al_saves,
	loses: m.ced_al_loses,
	held: m.ced_al_held,
	method: m.ced_al_method,
};

/** The words of the budgets section and the billed units, drawn in the build (`_perspectives/Adaptation.svelte`, `Evidence.svelte`). */
const ADAPTATION = {
	intro: m.ced_ad_intro,
	records: m.ced_ad_records,
	layers: m.ced_ad_layers,
	layersNote: m.ced_ad_layers_note,
	'per instance': m.ced_ad_instance,
	shared: m.ced_ad_shared,
	'at the provider': m.ced_ad_provider,
	bound: m.ced_ad_bound,
	enforced: m.ced_ad_enforced,
	intent: m.ced_ad_intent,
	intentNote: m.ced_ad_intent_note,
	work: m.ced_ad_work,
	waits: m.ced_ad_waits,
	measured: m.ced_ad_measured,
	method: m.ced_ad_method,
	pressure: m.ced_ad_pressure,
	units: m.ced_ev_units,
	unitsNote: m.ced_ev_units_note,
	day: m.ced_ev_day,
	origin: m.ced_ev_origin,
	cpuPerRun: m.ced_ev_cpu_per_run,
	originPerRun: m.ced_ev_origin_per_run,
	provisional: m.ced_ev_provisional,
	billed: m.ced_ev_billed_kind,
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
		movement: resolve(MOVEMENT, locale),
		allocation: resolve(ALLOCATION, locale),
		adaptation: resolve(ADAPTATION, locale),
		perspectives: resolve(PERSPECTIVES, locale),
		modes: resolve(MODES, locale),
		kinds: resolve(KINDS, locale),
	};
}

export type CedCopy = ReturnType<typeof cedCopy>;

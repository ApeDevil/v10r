/**
 * The words of the `/scalability` page, resolved in the build for the locale being written. Only
 * `+page.server.ts` imports this module's values, so the words travel in the file's data, once, in
 * one language, instead of in the script in all three (the placement `/cost-efficiency` and `/code-garden`
 * use). Components import only its types.
 *
 * The model's own words (resource labels, transition signals, failure notes, flows) are English in
 * the model and are shown through the page's `terms` (`scale-term.ts`).
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { MITIGATIONS } from '#lib/scalability/bottleneck-laboratory.ts';
import { WORKLOAD_CLASSES } from '#lib/scalability/demand-mix.ts';
import { FAILURE_CASES, FLOW_TIERS } from '#lib/scalability/scale-evaluation.ts';
import {
	ALLOWANCE_CONSEQUENCES,
	CAPACITY_CONSTRAINTS,
	CAPACITY_EVIDENCE_KINDS,
	REFERENCE_ARCHITECTURE_IDS,
	SCALING_STRATEGY_IDS,
} from '#patterns/architecture-engineering/index.ts';

/** One page-level message per key: `demandLead` reads `scale_demand_lead`. */
const FLAT = {
	rules_heading: m.scale_rules_heading,
	spectrum_heading: m.scale_spectrum_heading,
	spectrum_lead: m.scale_spectrum_lead,
	spectrum_aria: m.scale_spectrum_aria,
	spectrum_current: m.scale_spectrum_current,
	spectrum_illustrative: m.scale_spectrum_illustrative,
	spectrum_why: m.scale_spectrum_why,
	spectrum_start: m.scale_spectrum_start,
	spectrum_parts: m.scale_spectrum_parts,
	spectrum_appears: m.scale_spectrum_appears,
	spectrum_hypothetical: m.scale_spectrum_hypothetical,
	spectrum_gone: m.scale_spectrum_gone,
	spectrum_standing: m.scale_spectrum_standing,
	spectrum_regions: m.scale_spectrum_regions,
	lab_heading: m.scale_lab_heading,
	lab_lead: m.scale_lab_lead,
	lab_architecture: m.scale_lab_architecture,
	lab_demand: m.scale_lab_demand,
	lab_growth: m.scale_lab_growth,
	lab_peak: m.scale_lab_peak,
	lab_cache: m.scale_lab_cache,
	lab_requests: m.scale_lab_requests,
	lab_background: m.scale_lab_background,
	lab_hosts: m.scale_lab_hosts,
	lab_cores: m.scale_lab_cores,
	lab_hosts_off: m.scale_lab_hosts_off,
	lab_reset: m.scale_lab_reset,
	lab_static: m.scale_lab_static,
	lab_problems: m.scale_lab_problems,
	lab_summary_binding: m.scale_lab_summary_binding,
	lab_summary_first: m.scale_lab_summary_first,
	lab_summary_none: m.scale_lab_summary_none,
	lab_served: m.scale_lab_served,
	illustrative_note: m.scale_illustrative_note,
	tabs_aria: m.scale_tabs_aria,
	tabs_note: m.scale_tabs_note,
	demand_lead: m.scale_demand_lead,
	demand_chart: m.scale_demand_chart,
	demand_note: m.scale_demand_note,
	per_second: m.scale_per_second,
	peak: m.scale_peak,
	average: m.scale_average,
	workload_class: m.scale_workload_class,
	per_month: m.scale_per_month,
	average_per_second: m.scale_average_per_second,
	peak_per_second: m.scale_peak_per_second,
	in_flight: m.scale_in_flight,
	flow_lead: m.scale_flow_lead,
	flow_edge: m.scale_flow_edge,
	flow_no_edge: m.scale_flow_no_edge,
	flow_caption: m.scale_flow_caption,
	per_unit: m.scale_per_unit,
	flow_none: m.scale_flow_none,
	flow_note: m.scale_flow_note,
	flow_request: m.scale_flow_request,
	flow_data: m.scale_flow_data,
	flow_compute: m.scale_flow_compute,
	capacity_lead: m.scale_capacity_lead,
	capacity_binding: m.scale_capacity_binding,
	capacity_first: m.scale_capacity_first,
	capacity_candidates: m.scale_capacity_candidates,
	capacity_none: m.scale_capacity_none,
	capacity_note: m.scale_capacity_note,
	headroom: m.scale_headroom,
	window_month: m.scale_window_month,
	window_peak: m.scale_window_peak,
	used: m.scale_used,
	limit: m.scale_limit,
	utilisation: m.scale_utilisation,
	economics_lead: m.scale_economics_lead,
	economics_total: m.scale_economics_total,
	economics_floor: m.scale_economics_floor,
	economics_before: m.scale_economics_before,
	economics_priced: m.scale_economics_priced,
	economics_counted: m.scale_economics_counted,
	economics_nothing_counted: m.scale_economics_nothing_counted,
	unit: m.scale_unit,
	amount: m.scale_amount,
	cost: m.scale_cost,
	complexity_heading: m.scale_complexity_heading,
	complexity_standing: m.scale_complexity_standing,
	complexity_regions: m.scale_complexity_regions,
	complexity_deployments: m.scale_complexity_deployments,
	complexity_dependencies: m.scale_complexity_dependencies,
	complexity_synchronous: m.scale_complexity_synchronous,
	complexity_boundaries: m.scale_complexity_boundaries,
	complexity_hypothetical: m.scale_complexity_hypothetical,
	complexity_note: m.scale_complexity_note,
	resilience_lead: m.scale_resilience_lead,
	outcome_served: m.scale_outcome_served,
	outcome_refused: m.scale_outcome_refused,
	outcome_degraded: m.scale_outcome_degraded,
	outcome_unsupported: m.scale_outcome_unsupported,
	peak_served: m.scale_peak_served,
	spent_heading: m.scale_spent_heading,
	spent_none: m.scale_spent_none,
	lasts_days: m.scale_lasts_days,
	affects: m.scale_affects,
	failure_heading: m.scale_failure_heading,
	fails: m.scale_fails,
	nothing_fails: m.scale_nothing_fails,
	hosts_at_peak: m.scale_hosts_at_peak,
	evolution_lead: m.scale_evolution_lead,
	expands: m.scale_expands,
	simplifies: m.scale_simplifies,
	now: m.scale_now,
	range: m.scale_range,
	not_computed: m.scale_not_computed,
	yes_or_no: m.scale_yes_or_no,
	no_transitions: m.scale_no_transitions,
	serving_all_heading: m.scale_serving_all_heading,
	levers_heading: m.scale_levers_heading,
	binds_first: m.scale_binds_first,
	served_share: m.scale_served_share,
	list_month: m.scale_list_month,
	standing_parts: m.scale_standing_parts,
	mitigations_heading: m.scale_mitigations_heading,
	mitigations_note: m.scale_mitigations_note,
	mitigation: m.scale_mitigation,
	unavailable_no_hosts: m.scale_unavailable_no_hosts,
	unavailable_nothing_cacheable: m.scale_unavailable_nothing_cacheable,
	alternatives_heading: m.scale_alternatives_heading,
	alternatives_note: m.scale_alternatives_note,
	architecture: m.scale_architecture,
	evidence_heading: m.scale_evidence_heading,
	evidence_lead: m.scale_evidence_lead,
	evidence_kinds_heading: m.scale_evidence_kinds_heading,
	evidence_allowances_heading: m.scale_evidence_allowances_heading,
	evidence_checked: m.scale_evidence_checked,
	evidence_reference_heading: m.scale_evidence_reference_heading,
	limits_heading: m.scale_limits_heading,
	revision: m.scale_revision,
	further_heading: m.scale_further_heading,
} as const;

type Camel<S extends string> = S extends `${infer A}_${infer B}` ? `${A}${Capitalize<Camel<B>>}` : S;
type Flat = { [K in keyof typeof FLAT as Camel<K>]: string };

const UNITS = [
	'invocations',
	'activeCpuHours',
	'cdnRequests',
	'dataTransferGb',
	'originTransferGb',
	'hostHours',
	'databaseComputeHours',
	'cacheCommands',
	'interRegionTransferGb',
] as const;
const LEVERS = [
	'edgeCacheShare',
	'requestsPerSessionFactor',
	'backgroundQueriesFactor',
	'hostsPerRegion',
	'coresPerHost',
] as const;
const POSITIONS = ['below', 'within', 'above'] as const;
const EXAMPLES = ['quiet-site', 'growing-audience', 'launch-spike'] as const;

type Words<T extends readonly string[]> = Record<T[number], string>;

export interface ScaleCopy extends Flat {
	title: string;
	kinds: Words<typeof CAPACITY_EVIDENCE_KINDS>;
	kindTexts: Words<typeof CAPACITY_EVIDENCE_KINDS>;
	classes: Words<typeof WORKLOAD_CLASSES>;
	constraints: Words<typeof CAPACITY_CONSTRAINTS>;
	consequences: Words<[...typeof ALLOWANCE_CONSEQUENCES, 'saturated']>;
	tiers: { id: (typeof FLOW_TIERS)[number]; label: string }[];
	architectures: Words<typeof REFERENCE_ARCHITECTURE_IDS>;
	mitigations: Words<typeof MITIGATIONS>;
	strategies: Words<typeof SCALING_STRATEGY_IDS>;
	positions: Words<typeof POSITIONS>;
	failures: Words<typeof FAILURE_CASES>;
	levers: Words<typeof LEVERS>;
	units: Record<string, string>;
	examples: Words<typeof EXAMPLES>;
}

/** What the page shows of one reference architecture beside its evaluation (the model's words, English). */
export interface ArchitectureFacts {
	id: (typeof REFERENCE_ARCHITECTURE_IDS)[number];
	flows: { request: string; data: string; compute: string };
	hasHosts: boolean;
	/** Always-on hosts per region as modelled (0 without hosts). */
	hostsPerRegion: number;
}

/** What the evidence section shows: read in the build from the allowances, the reference profile and the model. */
export interface ScaleEvidence {
	allowances: {
		id: string;
		resource: string;
		amount: number;
		unit: string;
		kind: (typeof CAPACITY_EVIDENCE_KINDS)[number];
		checked: string;
		source: string;
	}[];
	reference: {
		title: string;
		work: string;
		workKind: (typeof CAPACITY_EVIDENCE_KINDS)[number];
		standing: string;
		standingKind: (typeof CAPACITY_EVIDENCE_KINDS)[number];
		assumptions: string[];
	};
	limits: string[];
	pricesChecked: string;
	revision: string;
}

/** One card of the architecture spectrum, as the build draws it. */
export interface SpectrumColumn {
	id: (typeof REFERENCE_ARCHITECTURE_IDS)[number];
	title: string;
	current: boolean;
	nodes: { id: string; kind: string; label: string; fresh: boolean; hypothetical: boolean }[];
	/** Labels of the node kinds the previous profile had and this one does not. */
	gone: string[];
	standingUnits: number;
	regions: number;
	/** The transition into this profile from the one before it: its strategies and its first criterion. */
	into: { strategies: string[]; signal: string } | null;
}

type Message = (inputs: Record<string, string>, options: { locale: Locale }) => string;
/** The words of one id, under `<group>_<id>`: `scale_kind_observed` is the kind `observed`. */
const GROUPED = {
	example_quiet_site: m.scale_example_quiet_site,
	example_growing_audience: m.scale_example_growing_audience,
	example_launch_spike: m.scale_example_launch_spike,
	kind_observed: m.scale_kind_observed,
	kind_measured: m.scale_kind_measured,
	kind_documented: m.scale_kind_documented,
	kind_modelled: m.scale_kind_modelled,
	kind_theoretical: m.scale_kind_theoretical,
	kind_unknown: m.scale_kind_unknown,
	kind_observed_text: m.scale_kind_observed_text,
	kind_measured_text: m.scale_kind_measured_text,
	kind_documented_text: m.scale_kind_documented_text,
	kind_modelled_text: m.scale_kind_modelled_text,
	kind_theoretical_text: m.scale_kind_theoretical_text,
	kind_unknown_text: m.scale_kind_unknown_text,
	class_reading: m.scale_class_reading,
	class_write: m.scale_class_write,
	class_agent_call: m.scale_class_agent_call,
	class_crawler_fetch: m.scale_class_crawler_fetch,
	constraint_performance: m.scale_constraint_performance,
	constraint_safety: m.scale_constraint_safety,
	constraint_economic: m.scale_constraint_economic,
	constraint_capability: m.scale_constraint_capability,
	consequence_billed: m.scale_consequence_billed,
	consequence_cut_off: m.scale_consequence_cut_off,
	consequence_suspended: m.scale_consequence_suspended,
	consequence_refused: m.scale_consequence_refused,
	consequence_degraded: m.scale_consequence_degraded,
	consequence_saturated: m.scale_consequence_saturated,
	tier_cdn: m.scale_tier_cdn,
	tier_function: m.scale_tier_function,
	tier_host: m.scale_tier_host,
	tier_database: m.scale_tier_database,
	tier_cache: m.scale_tier_cache,
	tier_replication: m.scale_tier_replication,
	architecture_minimal_static: m.scale_architecture_minimal_static,
	architecture_browser_interactive: m.scale_architecture_browser_interactive,
	architecture_full_stack: m.scale_architecture_full_stack,
	architecture_v10r_hybrid: m.scale_architecture_v10r_hybrid,
	architecture_independently_scaled: m.scale_architecture_independently_scaled,
	architecture_multi_region: m.scale_architecture_multi_region,
	mitigation_configured: m.scale_mitigation_configured,
	mitigation_remove_work: m.scale_mitigation_remove_work,
	mitigation_cache: m.scale_mitigation_cache,
	mitigation_vertical_scaling: m.scale_mitigation_vertical_scaling,
	mitigation_horizontal_scaling: m.scale_mitigation_horizontal_scaling,
	strategy_remove_work: m.scale_strategy_remove_work,
	strategy_bound_work: m.scale_strategy_bound_work,
	strategy_cache: m.scale_strategy_cache,
	strategy_vertical_scaling: m.scale_strategy_vertical_scaling,
	strategy_horizontal_scaling: m.scale_strategy_horizontal_scaling,
	strategy_autoscaling: m.scale_strategy_autoscaling,
	strategy_async_queue: m.scale_strategy_async_queue,
	strategy_decomposition: m.scale_strategy_decomposition,
	strategy_read_replicas: m.scale_strategy_read_replicas,
	strategy_partitioning: m.scale_strategy_partitioning,
	strategy_regional_distribution: m.scale_strategy_regional_distribution,
	strategy_orchestration: m.scale_strategy_orchestration,
	position_below: m.scale_position_below,
	position_within: m.scale_position_within,
	position_above: m.scale_position_above,
	failure_lose_one_host: m.scale_failure_lose_one_host,
	failure_lose_one_region: m.scale_failure_lose_one_region,
	failure_lose_the_database: m.scale_failure_lose_the_database,
	lever_edge_cache_share: m.scale_lever_edge_cache_share,
	lever_requests_per_session_factor: m.scale_lever_requests_per_session_factor,
	lever_background_queries_factor: m.scale_lever_background_queries_factor,
	lever_hosts_per_region: m.scale_lever_hosts_per_region,
	lever_cores_per_host: m.scale_lever_cores_per_host,
	unit_invocations: m.scale_unit_invocations,
	unit_active_cpu_hours: m.scale_unit_active_cpu_hours,
	unit_cdn_requests: m.scale_unit_cdn_requests,
	unit_data_transfer_gb: m.scale_unit_data_transfer_gb,
	unit_origin_transfer_gb: m.scale_unit_origin_transfer_gb,
	unit_host_hours: m.scale_unit_host_hours,
	unit_database_compute_hours: m.scale_unit_database_compute_hours,
	unit_cache_commands: m.scale_unit_cache_commands,
	unit_inter_region_transfer_gb: m.scale_unit_inter_region_transfer_gb,
} as const;

const messages = { ...FLAT, ...GROUPED } as unknown as Record<string, Message | undefined>;
/** Placeholders stay literal; the page fills them where it knows the figure. */
const KEEP = { ratio: '{ratio}', count: '{count}', date: '{date}', days: '{days}' };

const snake = (id: string) => id.replace(/-/g, '_').replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const camel = (key: string) => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

export function scaleCopy(locale: Locale): ScaleCopy {
	const say = (key: string) => {
		const message = messages[key];
		if (!message) throw new Error(`No message scale_${key}`);
		return message(KEEP, { locale });
	};
	const group = <T extends readonly string[]>(prefix: string, ids: T) =>
		Object.fromEntries(ids.map((id) => [id, say(`${prefix}_${snake(id)}`)])) as Words<T>;
	const flat = Object.fromEntries(Object.keys(FLAT).map((key) => [camel(key), say(key)])) as Flat;
	return {
		...flat,
		title: m.nav_scalability({}, { locale }),
		kinds: group('kind', CAPACITY_EVIDENCE_KINDS),
		kindTexts: Object.fromEntries(CAPACITY_EVIDENCE_KINDS.map((id) => [id, say(`kind_${id}_text`)])) as Words<
			typeof CAPACITY_EVIDENCE_KINDS
		>,
		classes: group('class', WORKLOAD_CLASSES),
		constraints: group('constraint', CAPACITY_CONSTRAINTS),
		consequences: group('consequence', [...ALLOWANCE_CONSEQUENCES, 'saturated'] as const),
		tiers: FLOW_TIERS.map((id) => ({ id, label: say(`tier_${id}`) })),
		architectures: group('architecture', REFERENCE_ARCHITECTURE_IDS),
		mitigations: group('mitigation', MITIGATIONS),
		strategies: group('strategy', SCALING_STRATEGY_IDS),
		positions: group('position', POSITIONS),
		failures: group('failure', FAILURE_CASES),
		levers: group('lever', LEVERS),
		units: group('unit', UNITS),
		examples: group('example', EXAMPLES),
	};
}

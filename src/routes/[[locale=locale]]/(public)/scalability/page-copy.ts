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
const FLAT = [
	'rules_heading',
	'spectrum_heading',
	'spectrum_lead',
	'spectrum_aria',
	'spectrum_current',
	'spectrum_illustrative',
	'spectrum_why',
	'spectrum_start',
	'spectrum_parts',
	'spectrum_appears',
	'spectrum_hypothetical',
	'spectrum_gone',
	'spectrum_standing',
	'spectrum_regions',
	'lab_heading',
	'lab_lead',
	'lab_architecture',
	'lab_demand',
	'lab_growth',
	'lab_peak',
	'lab_cache',
	'lab_requests',
	'lab_background',
	'lab_hosts',
	'lab_cores',
	'lab_hosts_off',
	'lab_reset',
	'lab_static',
	'lab_problems',
	'lab_summary_binding',
	'lab_summary_first',
	'lab_summary_none',
	'lab_served',
	'illustrative_note',
	'tabs_aria',
	'tabs_note',
	'demand_lead',
	'demand_chart',
	'demand_note',
	'per_second',
	'peak',
	'average',
	'workload_class',
	'per_month',
	'average_per_second',
	'peak_per_second',
	'in_flight',
	'flow_lead',
	'flow_edge',
	'flow_no_edge',
	'flow_caption',
	'per_unit',
	'flow_none',
	'flow_note',
	'flow_request',
	'flow_data',
	'flow_compute',
	'capacity_lead',
	'capacity_binding',
	'capacity_first',
	'capacity_candidates',
	'capacity_none',
	'capacity_note',
	'headroom',
	'window_month',
	'window_peak',
	'used',
	'limit',
	'utilisation',
	'economics_lead',
	'economics_total',
	'economics_floor',
	'economics_before',
	'economics_priced',
	'economics_counted',
	'economics_nothing_counted',
	'unit',
	'amount',
	'cost',
	'complexity_heading',
	'complexity_standing',
	'complexity_regions',
	'complexity_deployments',
	'complexity_dependencies',
	'complexity_synchronous',
	'complexity_boundaries',
	'complexity_hypothetical',
	'complexity_note',
	'resilience_lead',
	'outcome_served',
	'outcome_refused',
	'outcome_degraded',
	'outcome_unsupported',
	'peak_served',
	'spent_heading',
	'spent_none',
	'lasts_days',
	'affects',
	'failure_heading',
	'fails',
	'nothing_fails',
	'hosts_at_peak',
	'evolution_lead',
	'expands',
	'simplifies',
	'now',
	'range',
	'not_computed',
	'yes_or_no',
	'no_transitions',
	'serving_all_heading',
	'levers_heading',
	'binds_first',
	'served_share',
	'list_month',
	'standing_parts',
	'mitigations_heading',
	'mitigations_note',
	'mitigation',
	'unavailable_no_hosts',
	'unavailable_nothing_cacheable',
	'alternatives_heading',
	'alternatives_note',
	'architecture',
	'evidence_heading',
	'evidence_lead',
	'evidence_kinds_heading',
	'evidence_allowances_heading',
	'evidence_checked',
	'evidence_reference_heading',
	'limits_heading',
	'revision',
	'further_heading',
] as const;

type Camel<S extends string> = S extends `${infer A}_${infer B}` ? `${A}${Capitalize<Camel<B>>}` : S;
type Flat = { [K in (typeof FLAT)[number] as Camel<K>]: string };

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
const messages = m as unknown as Record<string, Message>;
/** Placeholders stay literal; the page fills them where it knows the figure. */
const KEEP = { ratio: '{ratio}', count: '{count}', date: '{date}', days: '{days}' };

const snake = (id: string) => id.replace(/-/g, '_').replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const camel = (key: string) => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

export function scaleCopy(locale: Locale): ScaleCopy {
	const say = (key: string) => {
		const message = messages[`scale_${key}`];
		if (!message) throw new Error(`No message scale_${key}`);
		return message(KEEP, { locale });
	};
	const group = <T extends readonly string[]>(prefix: string, ids: T) =>
		Object.fromEntries(ids.map((id) => [id, say(`${prefix}_${snake(id)}`)])) as Words<T>;
	const flat = Object.fromEntries(FLAT.map((key) => [camel(key), say(key)])) as Flat;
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

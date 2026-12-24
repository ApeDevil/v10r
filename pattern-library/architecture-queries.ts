/**
 * The Architecture Engineering tools of the Pattern MCP: `explore_architecture` and
 * `check_architecture`. Same contract as the registry tools in `query.ts` (which lists them in
 * `QUERY_TOOLS` and `REGISTRY_QUERIES`, so both transports serve them with no per-transport
 * code), and the same engine as the Studio (`architecture-engineering/`), so an agent and a
 * person get the identical, deterministic answer for the same input.
 *
 * Arguments are untrusted. The workload profile is read against the closed factor vocabulary;
 * the model goes through the Studio's fail-closed parser (strict keys, bounded sizes, integrity
 * checks). Nothing in either is executed. A refused profile is described in the vocabulary's
 * own literals; a refused model lists at most ten issues, each path and message length-bounded
 * and an unknown key reported at its parent, so caller text is never reflected at length.
 *
 * `include_cost` adds the economic side of the same decisions, read from the Cost-Efficient Design
 * engine (`src/lib/ced/`) exactly as the Studio's "Cost at scale" reads it: the one matching
 * (`decision-cost.ts`), the one engine and the one dated price list. Nothing is computed a second time.
 *
 * Framework-free and filesystem-free, like `query.ts`: the stdio server runs it under bare Bun.
 */

import { AMPLIFICATION_BACKING, AMPLIFICATION_EXAMPLES, GROWTH, type Growth } from '../src/lib/ced/amplification.ts';
import {
	DELIVERY_GROWTH,
	DEMAND_LEVELS,
	decisionCosts,
	deliveriesAtScale,
	exampleAtDefaults,
	type PricedMonth,
} from '../src/lib/ced/decision-cost.ts';
import { DEFAULT_SCENARIO } from '../src/lib/ced/delivery-scenario.ts';
import prices from '../src/lib/ced/prices.json' with { type: 'json' };
import type { PriceList } from '../src/lib/ced/workload-cost.ts';
import { type ArchitectureFit, architectureFits } from '../src/lib/scalability/architecture-fit.ts';
import {
	DEMAND_MIX_EXAMPLES,
	type DemandMix,
	WORKLOAD_CLASS_UNITS,
	WORKLOAD_CLASSES,
	type WorkloadClass,
} from '../src/lib/scalability/demand-mix.ts';
import { EVALUATION_LIMITS, type Quantity } from '../src/lib/scalability/scale-evaluation.ts';
import {
	ARCHITECTURE_MODEL_FORMAT,
	type ArchitectureFinding,
	checkArchitecture,
	countBySeverity,
	DECISION_CATALOG,
	type DecisionOutcome,
	ENGINEERING_DOMAIN_TITLES,
	EVIDENCE_KIND_LABELS,
	exploreWorkload,
	FINDING_SEVERITIES,
	findWorkloadExample,
	isFactorValue,
	MODEL_LIMITS,
	modelFromRecommendation,
	parseArchitectureModel,
	stringifyArchitectureFile,
	UNKNOWN,
	WORKLOAD_EXAMPLES,
	WORKLOAD_FACTOR_IDS,
	WORKLOAD_FACTOR_LABELS,
	WORKLOAD_FACTORS,
	type WorkloadFactor,
	type WorkloadProfile,
} from './architecture-engineering/index.ts';
import type { NextAction, QueryOutcome, ToolDef } from './query.ts';
import type { Registry } from './schema.ts';

/** Issues listed per refusal; the rest are counted. Keeps a hostile model from inflating the reply. */
const MAX_LISTED_ISSUES = 10;
const MAX_ISSUE_PATH = 80;
const MAX_ISSUE_MESSAGE = 160;

const EXAMPLE_IDS = WORKLOAD_EXAMPLES.map((example) => example.id);

const PROFILE_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	description: 'Workload factors; omit one (or pass "unknown") when not known: it is reported, never guessed.',
	properties: Object.fromEntries(
		WORKLOAD_FACTOR_IDS.map((factor) => [
			factor,
			// The factor's name says what it is; a label is sent only where it adds meaning.
			factor === 'dataOrigin'
				? { type: 'string', enum: [UNKNOWN, ...WORKLOAD_FACTORS[factor]], description: WORKLOAD_FACTOR_LABELS[factor] }
				: { type: 'string', enum: [UNKNOWN, ...WORKLOAD_FACTORS[factor]] },
		]),
	),
};

const DEMAND_EXAMPLE_IDS = DEMAND_MIX_EXAMPLES.map((example) => example.id);

/** Wire names of the workload classes, in `WORKLOAD_CLASSES` order. */
const DEMAND_FIELDS: Record<WorkloadClass, string> = {
	reading: 'reading',
	write: 'write',
	'agent-call': 'agent_call',
	'crawler-fetch': 'crawler_fetch',
};

const DEMAND_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	description: 'Units a month per class, peak ÷ average: fit to six reference architectures.',
	properties: {
		example: { type: 'string', enum: DEMAND_EXAMPLE_IDS },
		...Object.fromEntries(WORKLOAD_CLASSES.map((workloadClass) => [DEMAND_FIELDS[workloadClass], { type: 'number' }])),
		peak: { type: 'number' },
	},
};

export const ARCHITECTURE_TOOLS: ToolDef[] = [
	{
		name: 'explore_architecture',
		description:
			'Recommend an architecture for a workload as deterministic decision records (placement, runtime, interaction, data, deployment, acceleration): choice, rule, rejected alternatives, missing information, patterns.',
		inputSchema: {
			type: 'object',
			additionalProperties: false,
			properties: {
				profile: PROFILE_SCHEMA,
				example: {
					type: 'string',
					enum: EXAMPLE_IDS,
					description: 'Preset; profile overrides it.',
				},
				include_model: {
					type: 'boolean',
					description: 'Add a model for check_architecture.',
				},
				include_cost: {
					type: 'boolean',
					description: "Add the alternatives' cost at scale.",
				},
				demand: DEMAND_SCHEMA,
			},
		},
	},
	{
		name: 'check_architecture',
		description:
			'Check an architecture model with deterministic rules (exposed secrets, unauthenticated boundaries, main-thread CPU, long requests, protocols, failure handling, shared ownership, needless services): severity, constraint, fix, patterns.',
		inputSchema: {
			type: 'object',
			additionalProperties: false,
			properties: {
				model: {
					type: 'object',
					description: `An architecture model (format ${ARCHITECTURE_MODEL_FORMAT}) or an exported file { model, layout }; explore_architecture include_model returns one.`,
				},
			},
			required: ['model'],
		},
	},
];

const ok = (text: string): QueryOutcome => ({ ok: true, text });

const EXPLORE_RECOVERY: NextAction = {
	tool: 'explore_architecture',
	args: { example: 'lightweight-rest-api', include_model: true },
	why: 'returns a valid profile result and a starting model to adapt.',
};

const DEMAND_RECOVERY: NextAction = {
	tool: 'explore_architecture',
	why: 'call again with demand {"example": "growing-audience"}, or counts and a peak within the ranges named above.',
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function bulletList(items: readonly string[]): string {
	return items.map((item) => `- ${item}`).join('\n');
}

/** Read the profile without echoing caller text: unknown keys are counted, bad values named by factor. */
function readProfile(
	base: WorkloadProfile,
	input: unknown,
): { ok: true; profile: WorkloadProfile } | { ok: false; issues: string[] } {
	if (input === undefined) return { ok: true, profile: base };
	if (!isRecord(input)) return { ok: false, issues: ['profile must be an object of workload factors'] };
	const issues: string[] = [];
	const unknownKeys = Object.keys(input).filter((key) => !(WORKLOAD_FACTOR_IDS as string[]).includes(key)).length;
	if (unknownKeys > 0)
		issues.push(`${unknownKeys} key(s) are not workload factors (factors: ${WORKLOAD_FACTOR_IDS.join(', ')})`);
	const profile = { ...base } as Record<WorkloadFactor, string>;
	for (const factor of WORKLOAD_FACTOR_IDS) {
		const value = input[factor];
		if (value === undefined) continue;
		if (typeof value !== 'string' || !isFactorValue(factor, value)) {
			issues.push(`${factor} must be one of: ${[UNKNOWN, ...WORKLOAD_FACTORS[factor]].join(', ')}`);
			continue;
		}
		profile[factor] = value;
	}
	return issues.length > 0 ? { ok: false, issues } : { ok: true, profile: profile as WorkloadProfile };
}

function renderOutcome(outcome: DecisionOutcome): string {
	const basis = outcome.basis === 'rule' && outcome.rule ? `rule \`${outcome.rule}\`` : 'default — no rule matched';
	const inputs = Object.entries(outcome.inputs_used).map(([factor, value]) => `${factor}=${value}`);
	const lines = [
		`## ${outcome.title} (${ENGINEERING_DOMAIN_TITLES[outcome.domain]}) — \`${outcome.decision}\` r${outcome.decision_revision}`,
		`**Chosen:** ${outcome.chosen.approach} (\`${outcome.chosen.id}\`, ${basis})`,
		`**Because:** ${outcome.because}`,
		inputs.length > 0 ? `**Inputs used:** ${inputs.join(', ')}` : '',
		outcome.missing.length > 0
			? `**Missing information:**\n${bulletList(outcome.missing.map((entry) => `if ${entry.factors.join(' + ')} were known → could become \`${entry.would_choose}\``))}`
			: '',
		`**Alternatives:**\n${bulletList(
			outcome.alternatives.map((entry) => {
				const reasons = [
					...entry.contradicted_by.map((c) => `ruled out: ${c.factor}=${c.actual}, needs ${c.needs.join('/')}`),
					entry.reachable_with_more_information ? 'reachable with more information' : '',
					entry.outranked ? 'possible, but an earlier rule chose another option' : '',
				].filter((reason) => reason.length > 0);
				return `\`${entry.alternative.id}\` ${entry.alternative.approach} — ${reasons.join('; ') || `no rule chooses it; prefer when ${entry.alternative.prefer_when}`}`;
			}),
		)}`,
		`**Trade-offs:** + ${outcome.chosen.benefits.join('; ')} / − ${outcome.chosen.drawbacks.join('; ')}`,
		`**Revisit when:** ${outcome.changes_when.join('; ')}`,
		`**Evidence:** ${outcome.evidence.map((entry) => `[${EVIDENCE_KIND_LABELS[entry.kind]}] ${entry.claim}`).join(' · ')}`,
		outcome.chosen.patterns.length > 0 ? `**Patterns:** ${outcome.chosen.patterns.join(', ')}` : '',
	];
	return lines.filter((line) => line.length > 0).join('\n');
}

/** The growth classes by position, named by their keys in `amplification.ts` (the canonical page's table order). */
const GROWTH_NAMES = Object.fromEntries(Object.entries(GROWTH).map(([name, position]) => [position, name])) as Record<
	Growth,
	string
>;

const CANONICAL_PAGE = 'docs/foundation/cost-efficient-design.md';

function compact(value: number): string {
	return value === 0
		? '0'
		: new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3, notation: 'compact' }).format(value);
}

function money(value: number | null): string {
	if (value === null) return 'no price';
	return new Intl.NumberFormat('en-US', {
		style: 'currency',
		currency: prices.currency,
		...(value >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 }),
	}).format(value);
}

function invocations(month: PricedMonth): number {
	return month.lines.find((line) => line.unit === 'invocations')?.amount ?? 0;
}

/**
 * The economic side of a recommendation: per decision, which alternatives stand for a delivery of the
 * Cost Engineering Lab or an amplification example, the alternatives that would grow less with demand
 * than the chosen one (and what ruled them out), then both comparisons priced. Every figure comes from
 * `src/lib/ced/`; the closing list says what kind of fact each one is.
 */
function renderCostAtScale(outcomes: readonly DecisionOutcome[]): string {
	const costs = new Map(decisionCosts(DECISION_CATALOG.decisions).map((cost) => [cost.decision, cost]));
	const applied = new Map<string, string[]>();
	const decisions = outcomes.map((outcome) => {
		const cost = costs.get(outcome.decision);
		if (!cost) return `- \`${outcome.decision}\`: not compared.`;
		const byId = new Map(cost.alternatives.map((entry) => [entry.alternative, entry]));
		const chosen = byId.get(outcome.chosen.id);
		const compared = cost.alternatives.filter((entry) => entry.delivery !== null || entry.examples.length > 0);
		for (const entry of compared)
			for (const example of entry.examples)
				applied.set(example, [...(applied.get(example) ?? []), `${outcome.decision}/${entry.alternative}`]);
		const describe = (entry: (typeof compared)[number]) =>
			[
				entry.delivery ? `${entry.delivery} delivery (growth ${GROWTH_NAMES[DELIVERY_GROWTH[entry.delivery]]})` : '',
				entry.examples.length > 0 ? `example ${entry.examples.join(', ')}` : '',
			]
				.filter((part) => part.length > 0)
				.join('; ');
		const lines = [
			`- \`${outcome.decision}\`, chosen \`${outcome.chosen.id}\`: ${chosen && (chosen.delivery || chosen.examples.length > 0) ? describe(chosen) : 'not compared (its resources are not in the price list)'}`,
			...compared
				.filter((entry) => entry !== chosen)
				.map((entry) => `  - \`${entry.alternative}\`: ${describe(entry)}`),
		];
		const chosenGrowth = chosen?.delivery ? DELIVERY_GROWTH[chosen.delivery] : null;
		if (chosenGrowth !== null) {
			for (const entry of compared) {
				if (!entry.delivery || DELIVERY_GROWTH[entry.delivery] >= chosenGrowth) continue;
				const lost = outcome.alternatives.find((alternative) => alternative.alternative.id === entry.alternative);
				const reasons = lost?.contradicted_by.map((c) => `${c.factor}=${c.actual}, needs ${c.needs.join('/')}`) ?? [];
				lines.push(
					`  - Grows less with demand: \`${entry.alternative}\`${reasons.length > 0 ? ` — ruled out: ${reasons.join('; ')}` : lost?.reachable_with_more_information ? ' — reachable with more information' : ' — possible; an earlier rule chose another option'}`,
				);
			}
		}
		return lines.join('\n');
	});

	const deliveries = deliveriesAtScale(prices).map(
		(entry) =>
			`| ${entry.delivery} | ${GROWTH_NAMES[entry.growth]} | ${entry.months.map((month) => `${money(month.total)} (${compact(invocations(month))} inv.)`).join(' | ')} |`,
	);
	const examples = AMPLIFICATION_EXAMPLES.map((example) => {
		const { designs } = exampleAtDefaults(example.id, prices);
		const backing = AMPLIFICATION_BACKING[example.id];
		const [grows, bounds] = designs.map(
			(design) =>
				`${GROWTH_NAMES[design.growth]}, ${compact(design.work.invocations)} inv. + ${compact(design.work.calls)} calls per ask, ${money(design.month.total)}`,
		);
		const where = applied.get(example.id);
		return [
			`- **${example.id}** at ${compact(designs[0].month.demand)} asks a month: grows ${grows} · bounded ${bounds}`,
			`  Held here by: ${backing.contract ? `\`${backing.contract}\`` : 'no gate (documentation only)'}; records ${backing.records.join(', ')}. ${where ? `Applies to: ${where.join(', ')}.` : 'No alternative above applies it.'}`,
		].join('\n');
	});
	const s = DEFAULT_SCENARIO;
	return [
		'## Cost at scale (Cost-Efficient Design)',
		'cost = demand × amplification × resources per unit × unit price. An alternative is compared where it runs (a delivery: static file, cached render, render per ask) or by the amplification example whose records it applies; others are not in the price list.',
		decisions.join('\n'),
		`### Deliveries at scale\nIllustrative page: ${s.documentKb} KB document, ${s.assetRequests} assets of ${s.assetKb} KB in all, ${s.renderCpuMs} ms a render, ${s.cacheHitRatio * 100}% cache hits.\n\n| Delivery | Growth | ${DEMAND_LEVELS.map((level) => `${compact(level)} asks/month`).join(' | ')} |\n|---|---|${DEMAND_LEVELS.map(() => '---').join('|')}|\n${deliveries.join('\n')}`,
		`### Amplification examples (one design lets an ask grow, one bounds it)\n${examples.join('\n')}`,
		`### What each figure is\n${bulletList([
			`Illustrative estimate: every amount above is the engine run on the lab's default inputs. Calls to a dependency (database, metered service, model) are counted per ask but have no price in the list, so a total understates the design that makes more of them. Nothing here is measured; measured walks of this repository are in ${CANONICAL_PAGE} ("What this repository measured").`,
			`Dated provider price: ${prices.provider} ${prices.plan}, ${prices.region}, checked ${prices.checked} (${prices.currency}); no allowance, credit, tier or billing increment applied. Not a bill, a forecast or a cap.`,
			`Declared resource limit: a contract named under "Held here by" is this repository's declaration with a gate (the contract table in ${CANONICAL_PAGE}). It bounds what the application asks for, not what a provider bills.`,
			'External contractual cap: only a limit outside the application (a provider spend cap, a plan, a watchdog) bounds a bill; see docs/stack/ops/cost-safety.md. No figure here guarantees monetary safety.',
			`Apply: answer the seven questions in order (get_file_excerpt ${CANONICAL_PAGE} section "The seven questions, in order"); growth classes callerInput, addressSpace and failure are defects. get_pattern cost-efficient-design for the records that hold each bound.`,
		])}`,
	].join('\n\n');
}

/** Read the demand without echoing caller text: an example, then counts and the peak over it. */
function readDemand(input: unknown): { ok: true; mix: DemandMix } | { ok: false; issues: string[] } {
	if (!isRecord(input)) return { ok: false, issues: ['demand must be an object'] };
	const fields = [...Object.values(DEMAND_FIELDS), 'peak', 'example'];
	const issues: string[] = [];
	const unknownKeys = Object.keys(input).filter((key) => !fields.includes(key)).length;
	if (unknownKeys > 0) issues.push(`${unknownKeys} key(s) are not demand fields (fields: ${fields.join(', ')})`);
	let base: DemandMix = {
		monthly: Object.fromEntries(WORKLOAD_CLASSES.map((workloadClass) => [workloadClass, 0])) as DemandMix['monthly'],
		peakToAverage: 1,
	};
	if (input.example !== undefined) {
		const example = DEMAND_MIX_EXAMPLES.find((entry) => entry.id === input.example);
		if (example) base = example.mix;
		else issues.push(`example must be one of: ${DEMAND_EXAMPLE_IDS.join(', ')}`);
	}
	const number = (field: string, fallback: number): number => {
		const value = input[field];
		if (value === undefined) return fallback;
		if (typeof value === 'number') return value;
		issues.push(`${field} must be a number`);
		return fallback;
	};
	const mix: DemandMix = {
		monthly: Object.fromEntries(
			WORKLOAD_CLASSES.map((workloadClass) => [
				workloadClass,
				number(DEMAND_FIELDS[workloadClass], base.monthly[workloadClass]),
			]),
		) as DemandMix['monthly'],
		peakToAverage: number('peak', base.peakToAverage),
	};
	return issues.length > 0 ? { ok: false, issues } : { ok: true, mix };
}

/** Demand problems name the model's fields; the caller wrote the wire names. */
function wireField(field: string): string {
	if (field === 'peakToAverage') return 'peak';
	const workloadClass = field.replace(/^monthly\./, '') as WorkloadClass;
	return DEMAND_FIELDS[workloadClass] ?? field;
}

function figure(value: number): string {
	if (!Number.isFinite(value)) return '∞';
	return value === 0 ? '0' : new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format(value);
}

function band(quantity: Quantity, write: (value: number) => string = figure): string {
	const [low, value, high] = [quantity.low, quantity.value, quantity.high].map(write);
	return low === high ? value : `${value} (${low}–${high})`;
}

const percent = (value: number) => `${figure(value * 100)} %`;

function renderFit(fit: ArchitectureFit): string {
	const bottleneck = fit.bottleneck;
	const binds = bottleneck
		? `${bottleneck.label}: ×${band(bottleneck.headroomFactor)}${bottleneck.binding ? ', binding now' : ''}${bottleneck.consequence ? `, ${bottleneck.consequence} when reached` : ''}${bottleneck.candidates.length > 1 ? `; bands overlap with ${bottleneck.candidates.slice(1).join(', ')}` : ''}`
		: 'nothing the mix meets has a known limit';
	const counted = fit.month.counted
		.filter((line) => line.amount > 0)
		.map((line) => `${figure(line.amount)} ${line.unit}`)
		.join(', ');
	const criteria = fit.criteria.map((criterion) => {
		const now = criterion.value ? `${band(criterion.value)} ${criterion.value.unit}` : 'not computed';
		const range = criterion.range
			? `${figure(criterion.range.low)}–${figure(criterion.range.high)} ${criterion.range.unit}`
			: 'no range';
		return `  - ${criterion.direction === 'expands' ? 'Expand' : 'Simplify'} to \`${criterion.to}\` (${criterion.constraint}): now ${now}, **${criterion.position}** ${range} [${criterion.criterionKind}]. ${criterion.signal}`;
	});
	return [
		`### \`${fit.architecture}\` ${fit.title}${fit.current ? ': the measured reference' : ': illustrative'}`,
		`- Serves: ${fit.unsupported.length > 0 ? `not ${fit.unsupported.join(', ')} (unsupported)` : 'every offered class'}; ${band(fit.servedShare, percent)} of offered units served [${fit.servedShare.kind}]`,
		`- Binds first: ${binds} [${bottleneck?.headroomFactor.kind ?? fit.kind}]`,
		`- Month at list price: ${money(fit.month.total)}${fit.month.coverage === 'partial' ? ` (a floor; counted, not priced: ${counted})` : ''}; ${fit.standingUnits} standing units`,
		criteria.length > 0
			? `- Transition criteria:\n${criteria.join('\n')}`
			: '- Transition criteria: none this mix can be placed against',
		fit.unknownLimits.length > 0 ? `- No stated limit (unknown, not unlimited): ${fit.unknownLimits.join('; ')}` : '',
	]
		.filter((line) => line.length > 0)
		.join('\n');
}

/** The fit of the six reference architectures to one demand mix, from the shared scale model. */
function renderArchitectureFit(mix: DemandMix): QueryOutcome | string {
	const result = architectureFits(mix, prices as PriceList);
	if (!result.ok) {
		return {
			ok: false,
			text: `Invalid demand:\n${bulletList(result.problems.map((problem) => problem.message.replace(problem.field, wireField(problem.field))))}`,
			diag: 'invalid_args',
			next: [DEMAND_RECOVERY],
		};
	}
	const offered = WORKLOAD_CLASSES.map(
		(workloadClass) => `${figure(mix.monthly[workloadClass])} ${WORKLOAD_CLASS_UNITS[workloadClass]}`,
	);
	return [
		'## Architecture fit at scale (Scale-Appropriate Architecture)',
		`Demand mix a month: ${offered.join('; ')}. Busiest hour: ${figure(mix.peakToAverage)} × the average. A what-if: every result is modelled at best, with its band.`,
		...result.fits.map(renderFit),
		`### What it cannot say\n${bulletList([
			...EVALUATION_LIMITS,
			'Headroom is a multiple of this mix before the resource binds, never a user count.',
			`Prices: ${prices.provider} ${prices.plan}, ${prices.region}, checked ${prices.checked}, before any allowance or credit.`,
			'Apply: name the demand, find what binds first, remove work before adding parts, and simplify on the same signals (get_pattern scale-appropriate-architecture; levers in the /scalability laboratory).',
		])}`,
	].join('\n\n');
}

export function exploreArchitecture(_registry: Registry, args: Record<string, unknown>): QueryOutcome {
	let base: WorkloadProfile | undefined;
	if (args.example !== undefined) {
		const example = typeof args.example === 'string' ? findWorkloadExample(args.example) : undefined;
		if (!example) {
			return {
				ok: false,
				text: `example must be one of: ${EXAMPLE_IDS.join(', ')}.`,
				diag: 'invalid_args',
				next: [EXPLORE_RECOVERY],
			};
		}
		base = example.profile;
	}
	const read = readProfile(
		base ?? (Object.fromEntries(WORKLOAD_FACTOR_IDS.map((factor) => [factor, UNKNOWN])) as WorkloadProfile),
		args.profile,
	);
	if (!read.ok) {
		return {
			ok: false,
			text: `Invalid profile:\n${bulletList(read.issues)}`,
			diag: 'invalid_args',
			next: [EXPLORE_RECOVERY],
		};
	}
	let fit: string | null = null;
	if (args.demand !== undefined) {
		const demand = readDemand(args.demand);
		if (!demand.ok) {
			return {
				ok: false,
				text: `Invalid demand:\n${bulletList(demand.issues)}`,
				diag: 'invalid_args',
				next: [DEMAND_RECOVERY],
			};
		}
		const rendered = renderArchitectureFit(demand.mix);
		if (typeof rendered !== 'string') return rendered;
		fit = rendered;
	}
	const recommendation = exploreWorkload(DECISION_CATALOG, read.profile);
	const known = WORKLOAD_FACTOR_IDS.length - recommendation.unknown_factors.length;
	const sections = [
		`# Architecture recommendation (${recommendation.outcomes.length} decisions, engine revision ${recommendation.engine_revision})`,
		`Based on ${known} of ${WORKLOAD_FACTOR_IDS.length} factors.${recommendation.unknown_factors.length > 0 ? ` Unknown: ${recommendation.unknown_factors.join(', ')}.` : ''}`,
		...recommendation.outcomes.map(renderOutcome),
	];
	if (args.include_model === true) {
		const model = modelFromRecommendation(recommendation);
		sections.push(`## Starting model\n\n\`\`\`json\n${stringifyArchitectureFile({ model })}\n\`\`\``);
	}
	if (args.include_cost === true) sections.push(renderCostAtScale(recommendation.outcomes));
	if (fit) sections.push(fit);
	sections.push(
		`---\n${bulletList([
			'Deterministic: the same profile and engine revision always give this result. No scoring formula, no inference.',
			'Preliminary: a recommendation names its rule and evidence kind; an estimate is not a measurement.',
			`Next: check_architecture on a model, get_pattern for the patterns named above${args.include_cost === true ? '' : ', include_cost to compare the alternatives at scale'}${fit ? '' : ', demand to fit the six reference architectures to a demand mix'}.`,
		])}`,
	);
	return ok(sections.join('\n\n'));
}

function renderFinding(entry: ArchitectureFinding): string {
	return [
		`- **[${entry.severity}] \`${entry.code}\`** at \`${entry.subject}\` — ${entry.detected}`,
		`  Why: ${entry.why}`,
		`  Constraint: ${entry.constraint}`,
		`  Fix: ${entry.fix}`,
		entry.patterns.length > 0 ? `  Patterns: ${entry.patterns.join(', ')}` : '',
	]
		.filter((line) => line.length > 0)
		.join('\n');
}

/** An unknown key is reported at its parent, so the caller's key text is never reflected. */
function describeIssue(issue: { path: string; message: string }): string {
	const path =
		issue.message === 'unknown key'
			? issue.path.split('.').slice(0, -1).join('.')
			: issue.path.slice(0, MAX_ISSUE_PATH);
	return `${path || '(root)'}: ${issue.message.slice(0, MAX_ISSUE_MESSAGE)}`;
}

export function checkArchitectureTool(_registry: Registry, args: Record<string, unknown>): QueryOutcome {
	let input = args.model;
	// An exported file wraps the model; the layout is presentation and plays no part in a check.
	if (isRecord(input) && isRecord(input.model) && input.nodes === undefined) input = input.model;
	if (!isRecord(input)) {
		return {
			ok: false,
			text: 'model must be an architecture model object.',
			diag: 'invalid_args',
			next: [EXPLORE_RECOVERY],
		};
	}
	if (JSON.stringify(input).length > MODEL_LIMITS.fileBytes) {
		return {
			ok: false,
			text: `model is larger than ${MODEL_LIMITS.fileBytes} characters.`,
			diag: 'invalid_args',
			next: [EXPLORE_RECOVERY],
		};
	}
	const parsed = parseArchitectureModel(input);
	if (!parsed.ok) {
		const listed = parsed.issues.slice(0, MAX_LISTED_ISSUES).map(describeIssue);
		const more = parsed.issues.length - listed.length;
		return {
			ok: false,
			text: `The model was refused — nothing was checked:\n${bulletList(listed)}${more > 0 ? `\n- …and ${more} more` : ''}`,
			diag: 'invalid_args',
			next: [EXPLORE_RECOVERY],
		};
	}
	const model = parsed.model;
	const findings = checkArchitecture(model);
	const counts = countBySeverity(findings);
	const security = findings.filter((entry) => entry.category === 'security');
	const design = findings.filter((entry) => entry.category !== 'security');
	const header = `# Architecture check: \`${model.id}\` (${model.nodes.length} components, ${model.connections.length} connections)`;
	const summary = FINDING_SEVERITIES.map((severity) => `${severity} ${counts[severity]}`).join(' · ');
	const body =
		findings.length === 0
			? 'No findings. The checks cover structure and stated facts only; they do not measure performance.'
			: [
					`## Security (${security.length})\n${security.length > 0 ? security.map(renderFinding).join('\n') : 'None.'}`,
					`## Design (${design.length})\n${design.length > 0 ? design.map(renderFinding).join('\n') : 'None.'}`,
				].join('\n\n');
	return ok(
		`${header}\n\n${summary}\n\n${body}\n\n---\n- Deterministic static checks; nothing in the model is executed and nothing is measured.`,
	);
}

/** The Architecture Engineering tools by name, merged into `REGISTRY_QUERIES`. */
export const ARCHITECTURE_QUERIES: Record<string, (registry: Registry, args: Record<string, unknown>) => QueryOutcome> =
	{
		explore_architecture: exploreArchitecture,
		check_architecture: checkArchitectureTool,
	};

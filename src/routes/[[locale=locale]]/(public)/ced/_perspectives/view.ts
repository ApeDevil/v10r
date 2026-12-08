/**
 * What the six perspectives of `/ced` draw, derived in the build from the sources the page already
 * reads: the canonical discipline and its contract table, the evidence documents, the registry record,
 * the declared limits and routes, the exposure map and the one cost engine. Nothing is written here a
 * second time; a reference that no longer resolves stops the build, as the page's load does.
 *
 * Numbers are formatted for the locale being built, and each bar carries its share of the largest
 * value in its column, so the drawings need no script.
 */
import { DEFAULT_SCENARIO, DELIVERIES, type Delivery, walkOfScenario } from '#lib/ced/delivery-scenario.ts';
import {
	CONTRACT_KINDS,
	type ContractKind,
	contractKind,
	EXPOSURE_MODES,
	type ExposureModeId,
} from '#lib/ced/exposure.ts';
import type { CedSectionId } from '#lib/ced/sections.ts';
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from '#lib/ced/workload-cost.ts';
import { formatNumber } from '#lib/i18n/formatting.ts';
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import * as m from '#lib/paraglide/messages.js';
import type {
	AdoptionCase,
	CostContract,
	CostDiscipline,
	CostEvidence,
	FindingState,
} from '#lib/server/docs/cost-discipline.ts';
import { CRAWLABLE_QUERY } from '#lib/server/http/crawlable-address.ts';
import { RENDER_BUDGET } from '#lib/server/http/render-budget.ts';
import { DYNAMIC_PUBLIC_ROUTES, REQUEST_STATE } from '#lib/server/http/static-delivery.ts';
import type { PrincipleView } from '#lib/server/patterns/index.ts';
import type { CedCopy } from '../page-copy.ts';

/** A figure as shown, and its share (0–1) of the largest in its column. */
export interface Bar {
	text: string;
	share: number;
}

interface Link {
	title: string;
	href: string;
}

export interface Declared {
	name: string;
	value: string;
	counted: string;
	where: string;
}

export interface CedView {
	copy: CedCopy;
	discipline: CostDiscipline;
	titles: Record<CedSectionId, string>;
	principle: PrincipleView;
	/** Localized addresses of the principle's anatomy and its documents. */
	hrefs: {
		principle: string;
		discipline: string | null;
		safety: string | null;
		inventory: string | null;
		adoption: string | null;
	};
	flow: { dynamic: string; state: string; crawlable: string; budget: string };
	exposure: {
		id: ExposureModeId;
		name: string;
		growth: string;
		defect: boolean;
		records: Link[];
		contracts: { name: string; where: string }[];
		findings: { number: number; finding: string; severity: string; state: FindingState }[];
		example: boolean;
	}[];
	lanes: { kind: ContractKind; name: string; contracts: CostContract[] }[];
	limits: Declared[];
	lab: {
		deliveries: { delivery: Delivery; name: string }[];
		rows: { unit: string; cells: Bar[] }[];
		totals: string[];
		views: string;
	};
	evidence: {
		incident: { period: string; invocations: Bar; cpu: Bar; transfer: Bar; billed: Bar }[];
		walks: { walk: string; phase: string; runs: Bar; cpu: Bar; bytes: Bar }[];
		states: { state: FindingState; name: string; count: number; share: number }[];
		adoption: AdoptionCase[];
	};
	tools: { path: string; describe: string }[];
}

/** Each value as text, with its share of the column's largest. */
function column(values: number[], text: (value: number) => string): Bar[] {
	const largest = Math.max(...values, 0);
	return values.map((value) => ({ text: text(value), share: largest > 0 ? value / largest : 0 }));
}

const UNIT_NAME = {
	invocations: 'unitInvocations',
	activeCpuHours: 'unitCpu',
	cdnRequests: 'unitRequests',
	dataTransferGb: 'unitTransfer',
	originTransferGb: 'unitOrigin',
} as const;

const DELIVERY_NAME = { static: 'deliveryStatic', cached: 'deliveryCached', dynamic: 'deliveryDynamic' } as const;

export interface CedViewSources {
	locale: Locale;
	copy: CedCopy;
	discipline: CostDiscipline;
	evidence: CostEvidence;
	principle: PrincipleView;
	titles: Record<CedSectionId, string>;
	prices: PriceList & { currency: string };
	limits: Declared[];
	/** The principle's reference with this id, or a stopped build. */
	referenced: (ids: readonly string[]) => { id: string; title: string }[];
	/** The canonical contract row whose "where" names this word, or a stopped build. */
	contract: (word: string) => CostContract;
}

export function cedView(sources: CedViewSources): CedView {
	const { locale, copy, discipline, evidence, principle } = sources;
	const words = copy.perspectives;
	const number = (value: number, options: Intl.NumberFormatOptions = {}) => formatNumber(value, locale, options);
	const href = (path: string) => localizeHref(path, { locale });
	const doc = (suffix: string) => {
		const found = principle.docs.find((entry) => entry.path.endsWith(suffix))?.href;
		return found ? href(found) : null;
	};

	const exposure = EXPOSURE_MODES.map((mode) => {
		const growth = discipline.growth[mode.growth];
		if (!growth) throw new Error(`The canonical page has no growth class ${mode.growth}`);
		return {
			id: mode.id,
			name: copy.modes[mode.id],
			growth: growth.growth,
			defect: growth.defect,
			records: sources
				.referenced(mode.records)
				.map((record) => ({ title: record.title, href: href(anatomyHref(record.id)) })),
			contracts: mode.contracts.map((word) => ({ name: word, where: sources.contract(word).where })),
			findings: mode.findings.map((number) => {
				const finding = evidence.findings.find((entry) => entry.number === number);
				if (!finding) throw new Error(`The inventory has no finding ${number}`);
				return finding;
			}),
			example: mode.example !== null,
		};
	});

	const lanes = CONTRACT_KINDS.map(({ kind }) => ({
		kind,
		name: copy.kinds[kind],
		contracts: discipline.contracts.filter((row) => contractKind(row.where) === kind),
	}));
	const unplaced = discipline.contracts.filter((row) => contractKind(row.where) === null);
	if (unplaced.length > 0) throw new Error(`No contract kind claims ${unplaced.map((row) => row.where).join(', ')}`);

	const results = DELIVERIES.map((delivery) =>
		workloadCost(resourcesOfWalk(walkOfScenario(DEFAULT_SCENARIO, delivery)), sources.prices),
	);
	const rows = results[0].map((line, index) => ({
		unit: copy.lab[UNIT_NAME[line.unit]],
		cells: column(
			results.map((lines) => lines[index].amount),
			(amount) =>
				amount === 0
					? '0'
					: number(amount, { maximumSignificantDigits: 3, notation: amount >= 1e6 ? 'compact' : 'standard' }),
		),
	}));
	const totals = results.map((lines) => {
		const total = pricedTotal(lines);
		return total === null
			? copy.lab.noPrice
			: number(total, {
					style: 'currency',
					currency: sources.prices.currency,
					...(total >= 100 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 }),
				});
	});

	const compact = (value: number) => number(value, { notation: 'compact', maximumSignificantDigits: 3 });
	const plain = (value: number) => number(value, { maximumFractionDigits: 1 });
	const { incident, measured, findings } = evidence;
	const invocations = column(
		incident.map((row) => row.invocations),
		compact,
	);
	const cpuHours = column(
		incident.map((row) => row.cpuHours),
		(value) => `${plain(value)} h`,
	);
	const transfer = column(
		incident.map((row) => row.transferGb),
		(value) => `${plain(value)} GB`,
	);
	const billed = column(
		incident.map((row) => row.billedUsd),
		(value) => number(value, { style: 'currency', currency: 'USD' }),
	);
	const runs = column(
		measured.map((row) => row.runs),
		(value) => number(value),
	);
	const cpu = column(
		measured.map((row) => row.cpuSeconds),
		(value) => `${plain(value)} s`,
	);
	const bytes = column(
		measured.map((row) => row.megabytes),
		(value) => `${plain(value)} MB`,
	);
	const states = (['fixed', 'accepted', 'open'] as const).map((state) => {
		const count = findings.filter((finding) => finding.state === state).length;
		return { state, name: words[state], count, share: count / findings.length };
	});

	return {
		copy,
		discipline,
		titles: sources.titles,
		principle,
		hrefs: {
			principle: href(anatomyHref(principle.id)),
			discipline: doc('cost-efficient-design.md'),
			safety: doc('cost-safety.md'),
			inventory: doc('cost-exposure-inventory.md'),
			adoption: doc('cost-efficient-design-adoption.md'),
		},
		flow: {
			dynamic: m.ced_flow_count_dynamic({ count: Object.keys(DYNAMIC_PUBLIC_ROUTES).length }, { locale }),
			state: m.ced_flow_count_state({ count: Object.keys(REQUEST_STATE).length }, { locale }),
			crawlable: m.ced_flow_count_crawlable({ count: Object.keys(CRAWLABLE_QUERY).length }, { locale }),
			budget: m.ced_flow_budget({ renders: RENDER_BUDGET.renders }, { locale }),
		},
		exposure,
		lanes,
		limits: sources.limits,
		lab: {
			deliveries: DELIVERIES.map((delivery) => ({ delivery, name: copy.lab[DELIVERY_NAME[delivery]] })),
			rows,
			totals,
			views: number(DEFAULT_SCENARIO.pageViews, { notation: 'compact' }),
		},
		evidence: {
			incident: incident.map((row, index) => ({
				period: row.period,
				invocations: invocations[index],
				cpu: cpuHours[index],
				transfer: transfer[index],
				billed: billed[index],
			})),
			walks: measured.map((row, index) => ({
				walk: row.walk,
				phase: row.phase,
				runs: runs[index],
				cpu: cpu[index],
				bytes: bytes[index],
			})),
			states,
			adoption: evidence.adoption,
		},
		tools: [
			{ path: 'scripts/perf/serve-build-output.ts', describe: copy.page.toolServe },
			{ path: 'scripts/perf/crawl-cost.ts', describe: copy.page.toolCrawl },
			{ path: 'scripts/cost/workload-cost.ts', describe: copy.page.toolWorkload },
		],
	};
}

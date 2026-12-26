/**
 * What the six perspectives of `/cost-efficiency` draw, derived in the build from the sources the page already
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
import { type ByteClass, readCensus } from '#lib/ced/movement-census.ts';
import type { CedSectionId } from '#lib/ced/sections.ts';
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from '#lib/ced/workload-cost.ts';
import { repositoryFileHref } from '#lib/docs/repository-links.ts';
import { formatNumber } from '#lib/i18n/formatting.ts';
import { type Locale, localizeHref } from '#lib/i18n/index.ts';
import { anatomyHref } from '#lib/ontology/atlas-address.ts';
import * as m from '#lib/paraglide/messages.js';
import type {
	AdoptionCase,
	AllocationLenses,
	AllocationLensRow,
	AllocationTradeoff,
	AllocationVerdict,
	ChangeStatus,
	CostContract,
	CostDiscipline,
	CostEvidence,
	DataLenses,
	DataLensRow,
	DataTradeoff,
	FigureKind,
	FindingState,
	SeparateQuestion,
} from '#lib/server/docs/cost-discipline.ts';
import type { CountScope, ResourceAdaptation } from '#lib/server/docs/resource-adaptation.ts';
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
		/** The canonical section the two data lenses share. */
		lenses: string | null;
		/** The canonical section on resource entitlement and data meaning. */
		allocation: string | null;
		/** The canonical section on resource-adaptive operation. */
		adaptation: string | null;
		/** The Scalability page's section on resource pressure. */
		pressure: string;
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
	/** Data movement and data computation: the two lenses, one measured page view, the shared trade-offs. */
	movement: {
		lenses: DataLensRow[];
		records: LensRecord[];
		census: {
			name: string;
			byteClass: ByteClass;
			neededBy: string;
			decoded: Bar;
			encoded: string;
			beforeUse: boolean;
			bounded: boolean;
		}[];
		totals: string;
		tradeoffs: DataTradeoff[];
	};
	/** Resource entitlement and data meaning: the two records, who may spend what, the four questions, the program's evidence. */
	allocation: {
		records: LensRecord[];
		classes: string[];
		rows: {
			operation: string;
			describe: string;
			cells: { verdict: AllocationVerdict; name: string; bound: string }[];
		}[];
		questions: SeparateQuestion[];
		lenses: AllocationLensRow[];
		changes: {
			change: string;
			before: string;
			after: string;
			figure: { kind: FigureKind; name: string };
			status: { kind: ChangeStatus; name: string } | null;
		}[];
		deployed: boolean;
		tradeoffs: AllocationTradeoff[];
	};
	/** Resource-adaptive operation: the two records, the budget layers, the work that waits, the billed days. */
	adaptation: {
		records: LensRecord[];
		layers: {
			layer: string;
			bound: string;
			scope: { kind: CountScope; name: string };
			enforcedBy: string;
			status: { kind: ChangeStatus; name: string };
		}[];
		intent: { work: string; waitsFor: string; measured: string; status: { kind: ChangeStatus; name: string } }[];
		days: {
			day: string;
			provisional: boolean;
			invocations: Bar;
			cpu: Bar;
			origin: Bar;
			cpuPerRun: Bar;
			originPerRun: Bar;
		}[];
	};
}

interface LensRecord {
	id: string;
	title: string;
	kind: string;
	maturity: string;
	why: string;
	href: string;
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
	/** The two data lenses as the canonical page states them. */
	lenses: DataLenses;
	/** The classes of bytes the ratchets of `budgets.json` hold. */
	bounded: ReadonlySet<ByteClass>;
	/** Resource entitlement and data meaning as the canonical page and the allocation document state them. */
	allocation: AllocationLenses;
	/** Resource-adaptive operation as the canonical page states it. */
	adaptation: ResourceAdaptation;
}

/** The two lens records, each a reference of the principle and a specialization of it. */
export const DATA_LENS_IDS = ['data-movement-efficiency', 'data-computation-efficiency'] as const;

/** The two allocation records, each a reference of the principle and a specialization of it. */
export const ALLOCATION_LENS_IDS = ['resource-entitlement', 'data-meaning-efficiency'] as const;

/** The two records of resource-adaptive operation, each a reference of the principle. */
export const ADAPTATION_IDS = ['resource-adaptive-architecture', 'intent-driven-execution'] as const;

export function cedView(sources: CedViewSources): CedView {
	const { locale, copy, discipline, evidence, principle } = sources;
	const words = copy.perspectives;
	const number = (value: number, options: Intl.NumberFormatOptions = {}) => formatNumber(value, locale, options);
	const href = (path: string) => localizeHref(path, { locale });
	const doc = (suffix: string) => {
		const found = principle.docs.find((entry) => entry.path.endsWith(suffix));
		if (!found) return null;
		return found.href ? href(found.href) : repositoryFileHref(found.path);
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

	const disciplineHref = doc('cost-efficient-design.md');
	const kb = (value: number) => number(value, { maximumFractionDigits: 1 });
	const census = sources.lenses.census;
	const reading = readCensus(census, sources.bounded);
	const decoded = column(
		census.map((row) => row.decodedKb),
		kb,
	);
	const sum = (rows: readonly { decodedKb: number }[]) => rows.reduce((total, row) => total + row.decodedKb, 0);
	const lensRecord = (id: string): LensRecord => {
		const record = principle.references.find((reference) => reference.id === id);
		if (!record) throw new Error(`${principle.id} no longer references ${id}`);
		const { title, kind, maturity, why } = record;
		return { id, title, kind, maturity: String(maturity), why, href: href(anatomyHref(id)) };
	};
	const movement = {
		lenses: sources.lenses.lenses,
		records: DATA_LENS_IDS.map(lensRecord),
		census: census.map((row, index) => ({
			name: row.name,
			byteClass: row.byteClass,
			neededBy: row.neededBy === 'view' ? 'the view' : row.neededBy,
			decoded: decoded[index],
			encoded: row.encodedKb === null ? copy.movement.unknown : kb(row.encodedKb),
			beforeUse: reading.movedBeforeUse.includes(row),
			bounded: !reading.unbounded.includes(row.byteClass),
		})),
		totals: m.ced_mv_totals(
			{
				decoded: kb(reading.decodedKb),
				before: kb(sum(reading.movedBeforeUse)),
				unbounded: kb(sum(census.filter((row) => reading.unbounded.includes(row.byteClass)))),
				encoded: kb(reading.encodedKnownKb),
			},
			{ locale },
		),
		tradeoffs: sources.lenses.tradeoffs,
	};

	const said = copy.allocation;
	const allocation = {
		records: ALLOCATION_LENS_IDS.map(lensRecord),
		classes: sources.allocation.classes,
		rows: sources.allocation.allocation.map((row) => ({
			operation: row.operation,
			describe: row.describe,
			cells: row.cells.map((cell) => ({ verdict: cell.verdict, name: said[cell.verdict], bound: cell.bound })),
		})),
		questions: sources.allocation.questions,
		lenses: sources.allocation.lenses,
		changes: sources.allocation.changes.map((row) => ({
			change: row.change,
			before: row.before,
			after: row.after,
			figure: { kind: row.figure, name: said[row.figure] },
			status: row.status && { kind: row.status, name: said[row.status] },
		})),
		deployed: sources.allocation.changes.some((row) => row.status === 'deployed'),
		tradeoffs: sources.allocation.tradeoffs,
	};

	const adapted = sources.adaptation;
	const status = (kind: ChangeStatus) => ({ kind, name: said[kind] });
	const days = adapted.days;
	const dayInvocations = column(
		days.map((row) => row.invocations),
		compact,
	);
	const dayCpu = column(
		days.map((row) => row.cpuHours),
		(value) => `${number(value, { maximumFractionDigits: 2 })} h`,
	);
	const dayOrigin = column(
		days.map((row) => row.originGb),
		(value) => `${number(value, { maximumFractionDigits: 2 })} GB`,
	);
	const dayCpuPerRun = column(
		days.map((row) => row.cpuMsPerInvocation),
		(value) => `${number(value)} ms`,
	);
	const dayOriginPerRun = column(
		days.map((row) => row.originKbPerInvocation),
		(value) => `${number(value)} KB`,
	);
	const adaptation = {
		records: ADAPTATION_IDS.map(lensRecord),
		layers: adapted.layers.map((row) => ({
			layer: row.layer,
			bound: row.bound,
			scope: { kind: row.counted, name: copy.adaptation[row.counted] },
			enforcedBy: row.enforcedBy,
			status: status(row.status),
		})),
		intent: adapted.intent.map((row) => ({
			work: row.work,
			waitsFor: row.waitsFor,
			measured: row.measured,
			status: status(row.status),
		})),
		days: days.map((row, index) => ({
			day: row.day,
			provisional: row.provisional,
			invocations: dayInvocations[index],
			cpu: dayCpu[index],
			origin: dayOrigin[index],
			cpuPerRun: dayCpuPerRun[index],
			originPerRun: dayOriginPerRun[index],
		})),
	};

	return {
		copy,
		discipline,
		titles: sources.titles,
		principle,
		hrefs: {
			principle: href(anatomyHref(principle.id)),
			discipline: disciplineHref,
			safety: doc('cost-safety.md'),
			inventory: doc('cost-exposure-inventory.md'),
			adoption: doc('cost-efficient-design-adoption.md'),
			lenses: disciplineHref && `${disciplineHref}#data-movement-and-data-computation`,
			allocation: disciplineHref && `${disciplineHref}#resource-entitlement-and-data-meaning`,
			adaptation: disciplineHref && `${disciplineHref}#resource-adaptive-operation`,
			pressure: `${href('/scalability')}#pressure`,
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
		movement,
		allocation,
		adaptation,
	};
}

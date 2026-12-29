/**
 * The cost-exposure map: the ways one ask becomes many units of work, each with the growth class it
 * has when nothing bounds it, the registry records that describe the bound, the resource-consumption
 * contracts that hold it (by a word of their "where" cell in the canonical contract table), the
 * findings of this repository's audit it covers (by number in `docs/foundation/cost-exposure-inventory.md`)
 * and the amplification example that illustrates it, if one does.
 *
 * Classification only: every fact it points at lives in its own source. The `/cost-efficiency` page checks each
 * reference at build time, and `exposure.test.ts` holds that every finding of the inventory is placed.
 */
import { type AmplificationExampleId, GROWTH, type Growth } from './amplification.ts';

export type ExposureModeId =
	| 'address-space'
	| 'renders'
	| 'fan-out'
	| 'retries'
	| 'dependencies'
	| 'scale-out'
	| 'model-consumption'
	| 'session'
	| 'observability'
	| 'per-view';

export interface ExposureMode {
	id: ExposureModeId;
	/** The class the work grows in when nothing bounds it. */
	growth: Growth;
	records: readonly string[];
	/** Words of the "where" cell of the contracts that hold the bound; empty where no gate does. */
	contracts: readonly string[];
	/** Inventory findings, by number. A finding may show more than one mode. */
	findings: readonly number[];
	example: AmplificationExampleId | null;
}

export const EXPOSURE_MODES: readonly ExposureMode[] = [
	{
		id: 'address-space',
		growth: GROWTH.addressSpace,
		records: ['bounded-address-space', 'static-delivery'],
		contracts: ['CRAWLABLE_QUERY'],
		findings: [6, 15, 29],
		example: 'address-space',
	},
	{
		id: 'renders',
		growth: GROWTH.constant,
		records: ['static-delivery', 'hierarchical-cache'],
		contracts: ['DYNAMIC_PUBLIC_ROUTES', 'DYNAMIC_RENDER_BUDGET'],
		findings: [2, 7, 16, 17, 30],
		example: null,
	},
	{
		id: 'fan-out',
		growth: GROWTH.callerInput,
		records: ['query-budget', 'rate-limiting'],
		contracts: ['ContentLength', 'createLimiter'],
		findings: [3, 8, 9, 14, 25],
		example: 'fan-out',
	},
	{
		id: 'retries',
		growth: GROWTH.failure,
		records: ['resilience-policy'],
		contracts: [],
		findings: [12, 22],
		example: 'retries',
	},
	{
		id: 'dependencies',
		growth: GROWTH.failure,
		records: ['hierarchical-cache', 'resilience-policy'],
		contracts: ['createLimiter'],
		findings: [4, 20, 26, 27, 28, 44],
		example: 'quota',
	},
	{
		id: 'scale-out',
		growth: GROWTH.constant,
		records: ['rate-limiting', 'static-delivery'],
		contracts: ['RENDER_BUDGET'],
		findings: [23, 26],
		example: 'scale-out',
	},
	{
		id: 'model-consumption',
		growth: GROWTH.callerInput,
		records: ['rate-limiting'],
		contracts: ['createLimiter', 'TRANSCRIPTION_BOUNDS'],
		findings: [1, 12, 13, 18, 19, 21, 22, 23, 27, 40, 45],
		example: null,
	},
	{
		id: 'session',
		growth: GROWTH.constant,
		records: ['static-delivery'],
		contracts: ['REQUEST_STATE'],
		findings: [24],
		example: null,
	},
	{
		id: 'observability',
		growth: GROWTH.failure,
		records: ['bounded-observability'],
		contracts: ['logRepeatedFailure'],
		findings: [5, 10, 11, 28],
		example: null,
	},
	{
		// What every view moves and computes even when nothing grows: a constant, multiplied by demand.
		id: 'per-view',
		growth: GROWTH.constant,
		records: ['data-movement-efficiency', 'data-computation-efficiency', 'performance-budget-ratchet'],
		contracts: ['ceilings'],
		findings: [31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43],
		example: null,
	},
];

export type ContractKind = 'admission' | 'budget' | 'rate' | 'size' | 'degradation';

/**
 * Where each contract of the canonical table acts, by a word of its "where" cell, in the order a
 * request meets them. The page refuses a contract row that no kind claims, so a new contract is placed
 * before it is drawn.
 */
export const CONTRACT_KINDS: readonly { kind: ContractKind; where: readonly string[] }[] = [
	{ kind: 'admission', where: ['DYNAMIC_PUBLIC_ROUTES', 'REQUEST_STATE', 'browserQuery', 'CRAWLABLE_QUERY'] },
	{ kind: 'budget', where: ['RENDER_BUDGET', 'CRAWL_PLAN', 'TRANSCRIPTION_BOUNDS'] },
	{ kind: 'rate', where: ['createLimiter'] },
	{ kind: 'size', where: ['ContentLength', 'maxDuration', 'ceilings'] },
	{ kind: 'degradation', where: ['logRepeatedFailure'] },
];

/** The kind of a contract row: the first kind one of whose words its "where" cell names; null when none does. */
export function contractKind(where: string): ContractKind | null {
	return CONTRACT_KINDS.find((entry) => entry.where.some((word) => where.includes(word)))?.kind ?? null;
}

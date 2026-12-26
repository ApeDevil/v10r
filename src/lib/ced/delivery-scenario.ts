/**
 * A delivery scenario: an illustrative month of page views, turned into the counters a measured
 * walk has (`BuildOutputStats`) for one way of delivering the page, so the shared engine
 * (`workload-cost.ts`) prices it exactly as it prices a measurement. Nothing here is measured: the
 * inputs are assumptions a reader sets on `/cost-efficiency`, bounded by `SCENARIO_BOUNDS`.
 *
 * - `static`: the page is a file. Every request is answered by the CDN; no function runs.
 * - `cached`: a function renders the page and the CDN keeps the result; a cache hit is answered
 *   like a file, a miss runs the function.
 * - `dynamic`: a function renders every view (no cache).
 *
 * Assets (script, style, images) are files in all three. Zero invocations is not zero cost: a file
 * still costs CDN requests and transfer.
 */
import type { BuildOutputStats } from './workload-cost.ts';

export type Delivery = 'static' | 'cached' | 'dynamic';

export const DELIVERIES: readonly Delivery[] = ['static', 'cached', 'dynamic'];

export interface DeliveryScenario {
	/** Page views a month. */
	pageViews: number;
	/** Size of the page's document as sent, in KB. */
	documentKb: number;
	/** Further file requests per view (script, style, images) not already cached by the browser. */
	assetRequests: number;
	/** Bytes of those assets per view, in KB. */
	assetKb: number;
	/** Share of views the CDN answers from its cache when the page is `cached`, 0 to 1. */
	cacheHitRatio: number;
	/** Function CPU time of one render, in milliseconds. */
	renderCpuMs: number;
}

export interface ScenarioBound {
	min: number;
	max: number;
	step: number;
}

/**
 * The most each input may be: a reader cannot ask the page for unbounded work or an absurd number.
 */
export const SCENARIO_BOUNDS: Record<keyof DeliveryScenario, ScenarioBound> = {
	pageViews: { min: 1_000, max: 1_000_000_000, step: 1_000 },
	documentKb: { min: 1, max: 500, step: 1 },
	assetRequests: { min: 0, max: 50, step: 1 },
	assetKb: { min: 0, max: 2000, step: 10 },
	cacheHitRatio: { min: 0, max: 1, step: 0.01 },
	renderCpuMs: { min: 1, max: 1000, step: 1 },
};

/**
 * An illustrative documentation page: 25 KB of compressed HTML, five uncached assets of 300 KB in
 * all, 90 ms a render (about what a render of a record's page took locally, see the canonical page),
 * and a CDN cache that answers nine views in ten. A starting point, not a measurement of this site.
 */
export const DEFAULT_SCENARIO: DeliveryScenario = {
	pageViews: 1e6,
	documentKb: 25,
	assetRequests: 5,
	assetKb: 300,
	cacheHitRatio: 0.9,
	renderCpuMs: 90,
};

const KB = 1e3;

function clamp(value: number, { min, max }: ScenarioBound): number {
	return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}

/** The scenario with every input inside its bound; a count of views or requests is whole. */
export function boundedScenario(scenario: DeliveryScenario): DeliveryScenario {
	return {
		pageViews: Math.round(clamp(scenario.pageViews, SCENARIO_BOUNDS.pageViews)),
		documentKb: clamp(scenario.documentKb, SCENARIO_BOUNDS.documentKb),
		assetRequests: Math.round(clamp(scenario.assetRequests, SCENARIO_BOUNDS.assetRequests)),
		assetKb: clamp(scenario.assetKb, SCENARIO_BOUNDS.assetKb),
		cacheHitRatio: clamp(scenario.cacheHitRatio, SCENARIO_BOUNDS.cacheHitRatio),
		renderCpuMs: clamp(scenario.renderCpuMs, SCENARIO_BOUNDS.renderCpuMs),
	};
}

/** One month of the scenario as the counters of a walk, for one delivery. Inputs are bounded first. */
export function walkOfScenario(input: DeliveryScenario, delivery: Delivery): BuildOutputStats {
	const s = boundedScenario(input);
	const hitRatio = delivery === 'static' ? 1 : delivery === 'cached' ? s.cacheHitRatio : 0;
	const renders = s.pageViews * (1 - hitRatio);
	const fileViews = s.pageViews - renders;
	return {
		file: fileViews + s.pageViews * s.assetRequests,
		function: renders,
		route: 0,
		fileBytes: (fileViews * s.documentKb + s.pageViews * s.assetKb) * KB,
		functionBytes: renders * s.documentKb * KB,
		functionCpuMs: renders * s.renderCpuMs,
	};
}

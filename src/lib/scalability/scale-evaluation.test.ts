import { describe, expect, it } from 'vitest';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { architectureMonth } from '#lib/ced/reference-architecture-cost.ts';
import type { PriceList } from '#lib/ced/workload-cost.ts';
import {
	CAPACITY_EVIDENCE_KINDS,
	type CapacityEvidenceKind,
	REFERENCE_ARCHITECTURE_IDS,
	type ReferenceArchitectureId,
	referenceArchitecture,
} from '#patterns/architecture-engineering/index.ts';
import { DEMAND_MIX_EXAMPLES, type DemandMix, WORKLOAD_CLASSES } from './demand-mix.ts';
import { classUnit, evaluateScale, type Quantity, type ScaleEvaluation } from './scale-evaluation.ts';

const list = prices as PriceList;

const mixOf = (reading: number, extra: Partial<DemandMix['monthly']> = {}, peakToAverage = 4): DemandMix => ({
	monthly: { reading, write: 0, 'agent-call': 0, 'crawler-fetch': 0, ...extra },
	peakToAverage,
});

function evaluate(
	id: ReferenceArchitectureId,
	mix: DemandMix,
	variant: Parameters<typeof evaluateScale>[3] = {},
): ScaleEvaluation {
	const result = evaluateScale(id, mix, list, variant);
	if (!result.ok) throw new Error(JSON.stringify(result.problems));
	return result.evaluation;
}

function quantities(value: unknown, found: Quantity[] = []): Quantity[] {
	if (Array.isArray(value)) for (const entry of value) quantities(entry, found);
	else if (value && typeof value === 'object') {
		const record = value as Record<string, unknown>;
		if ('value' in record && 'unit' in record && 'kind' in record && 'low' in record)
			found.push(record as unknown as Quantity);
		for (const entry of Object.values(record)) quantities(entry, found);
	}
	return found;
}

const resource = (evaluation: ScaleEvaluation, id: string) =>
	evaluation.capacity.resources.find((entry) => entry.id === id);

describe('scale evaluation: input bounds', () => {
	it('refuses non-finite and out-of-range input with named problems, never clamps', () => {
		const result = evaluateScale('v10r-hybrid', { ...mixOf(Number.NaN), peakToAverage: 0.5 }, list, {
			edgeCacheShare: 2,
		});
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.problems.map((problem) => `${problem.field}:${problem.code}`).sort()).toEqual([
			'edgeCacheShare:out-of-range',
			'monthly.reading:not-finite',
			'peakToAverage:out-of-range',
		]);
	});

	it('refuses a host lever on a profile without hosts as unsupported (it would change the topology)', () => {
		const result = evaluateScale('v10r-hybrid', mixOf(1000), list, { hostsPerRegion: 4 });
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.problems[0]?.code).toBe('unsupported');
	});

	it('is deterministic: the same input gives the same evaluation', () => {
		const mix = DEMAND_MIX_EXAMPLES[1]?.mix ?? mixOf(1);
		expect(evaluate('full-stack', mix)).toEqual(evaluate('full-stack', mix));
	});

	it('evaluates every profile at every example mix and at the bounds', () => {
		const extremes = [mixOf(0, {}, 1), mixOf(1e9, { write: 1e9, 'agent-call': 1e9, 'crawler-fetch': 1e9 }, 730)];
		for (const id of REFERENCE_ARCHITECTURE_IDS) {
			for (const mix of [...DEMAND_MIX_EXAMPLES.map((example) => example.mix), ...extremes]) {
				const evaluation = evaluate(id, mix);
				for (const entry of quantities(evaluation)) {
					expect(Number.isNaN(entry.value), `${id}: ${entry.unit}`).toBe(false);
					expect(entry.low).toBeLessThanOrEqual(entry.value);
					expect(entry.high).toBeGreaterThanOrEqual(entry.value);
				}
			}
		}
	});
});

describe('scale evaluation: evidence and units', () => {
	it('labels every number with a capacity evidence kind; nothing at a what-if demand is stronger than modelled, except dated limits', () => {
		const evaluation = evaluate('v10r-hybrid', DEMAND_MIX_EXAMPLES[0]?.mix ?? mixOf(1));
		for (const entry of evaluation.capacity.resources) {
			expect(CAPACITY_EVIDENCE_KINDS).toContain(entry.used.kind);
			expect(['modelled', 'unknown'] satisfies CapacityEvidenceKind[]).toContain(entry.used.kind);
			if (entry.limit && entry.window === 'month') expect(['documented', 'observed']).toContain(entry.limit.kind);
		}
		for (const entry of quantities(evaluation)) expect(entry.unit.length).toBeGreaterThan(0);
	});

	it('states a limit as unknown (null) rather than inventing one: serverless runs and database load at the peak', () => {
		const evaluation = evaluate('full-stack', mixOf(1e5));
		for (const id of ['function-runs-at-peak', 'database-at-peak']) {
			const entry = resource(evaluation, id);
			expect(entry?.limit).toBeNull();
			expect(entry?.utilisation).toBeNull();
			expect(entry?.headroomFactor).toBeNull();
		}
		expect(evaluation.limits.some((limit) => /Queueing delay is not modelled/.test(limit))).toBe(true);
	});

	it('prices only through the CED engine: the month equals architectureMonth of the same work', () => {
		const evaluation = evaluate('full-stack', mixOf(1e4, { write: 500, 'crawler-fetch': 1e4 }));
		const architecture = referenceArchitecture('full-stack');
		const work = { ...architecture.sessionWork };
		for (const workloadClass of WORKLOAD_CLASSES) {
			const unit = classUnit(architecture, workloadClass);
			const count = { reading: 1e4, write: 500, 'agent-call': 0, 'crawler-fetch': 1e4 }[workloadClass];
			if (!unit) continue;
			if (workloadClass === 'reading') {
				for (const key of ['fileRequests', 'fileKb', 'invocations', 'functionCpuMs', 'functionKb'] as const)
					work[key] = 0;
			}
			for (const key of ['fileRequests', 'fileKb', 'invocations', 'functionCpuMs', 'functionKb'] as const)
				work[key] += unit.work[key] * count;
		}
		const direct = architectureMonth({ ...architecture, sessionWork: work }, list, 1);
		expect(evaluation.economics.month.lines).toEqual(direct.lines);
	});
});

describe('scale evaluation: served is not offered', () => {
	it('reports demand a profile cannot serve as unsupported, with nothing served', () => {
		const evaluation = evaluate('minimal-static', mixOf(1000, { write: 200 }));
		const write = evaluation.resilience.outcomes.find((outcome) => outcome.workloadClass === 'write');
		expect(write).toMatchObject({ offered: 200, unsupported: 200, refused: 0 });
		expect(write?.served.value).toBe(0);
		expect(evaluation.demand.unsupported).toEqual(['write']);
		expect(evaluation.evolution.servingAllClasses).not.toContain('minimal-static');
		expect(evaluation.evolution.servingAllClasses).toContain('full-stack');
	});

	it('refuses database-dependent demand once the database quota is spent, and keeps file pages served', () => {
		// v10r today: the background floor alone spends the Neon Free quota (#84).
		const evaluation = evaluate('v10r-hybrid', mixOf(1000, { write: 300 }));
		const neon = evaluation.resilience.spent.find((entry) => entry.allowance === 'neon-free-compute');
		expect(neon?.consequence).toBe('suspended');
		expect(neon?.affectedClasses).toEqual(['write']);
		const write = evaluation.resilience.outcomes.find((outcome) => outcome.workloadClass === 'write');
		const reading = evaluation.resilience.outcomes.find((outcome) => outcome.workloadClass === 'reading');
		expect(write?.served.value).toBeLessThan(300);
		expect((write?.served.value ?? 0) + (write?.refused ?? 0)).toBeCloseTo(300, 6);
		expect(reading?.served.value).toBe(1000);
		expect(resource(evaluation, 'neon-free-compute')?.headroomFactor?.value).toBe(0);
		expect(evaluation.capacity.bottleneck).toMatchObject({ resource: 'neon-free-compute', binding: true });
	});

	it('marks a spent limiter store as degraded, not refused', () => {
		const evaluation = evaluate('v10r-hybrid', mixOf(400_000));
		const upstash = evaluation.resilience.spent.find((entry) => entry.allowance === 'upstash-free-commands');
		expect(upstash?.consequence).toBe('degraded');
		const reading = evaluation.resilience.outcomes.find((outcome) => outcome.workloadClass === 'reading');
		expect(reading?.degradedBy).toContain('upstash-free-commands');
		expect(reading?.served.value).toBe(400_000);
	});

	it('serves at most capacity at a saturated peak, and losing a host raises utilisation (N+1)', () => {
		const evaluation = evaluate('independently-scaled', mixOf(2e8, {}, 50));
		const host = resource(evaluation, 'host-cpu-at-peak');
		expect(host?.utilisation?.value).toBeGreaterThan(1);
		const reading = evaluation.resilience.outcomes.find((outcome) => outcome.workloadClass === 'reading');
		expect(reading?.peakServedShare).toBeCloseTo(1 / (host?.utilisation?.value ?? 1), 9);
		const lost = evaluation.resilience.failureCases.find((entry) => entry.failure === 'lose-one-host');
		expect(lost?.peakHostUtilisation).toBeCloseTo(((host?.utilisation?.value ?? 0) * 3) / 2, 9);
	});
});

describe('scale evaluation: monotonicity and levers', () => {
	it('uses more of every allowance and leaves less headroom as demand grows', () => {
		for (const id of REFERENCE_ARCHITECTURE_IDS) {
			let previous: ScaleEvaluation | null = null;
			for (const reading of [0, 1e3, 1e4, 1e5, 1e6]) {
				const evaluation = evaluate(id, mixOf(reading, { 'crawler-fetch': reading }));
				if (previous) {
					for (const entry of evaluation.capacity.resources) {
						const before = previous.capacity.resources.find((other) => other.id === entry.id);
						expect(entry.used.value).toBeGreaterThanOrEqual(before?.used.value ?? 0);
					}
					expect(evaluation.economics.month.total ?? 0).toBeGreaterThanOrEqual(previous.economics.month.total ?? 0);
				}
				previous = evaluation;
			}
		}
	});

	it('removing work (bundling) moves the CDN request allowance further away and lowers the priced total', () => {
		const mix = mixOf(5e4);
		const before = evaluate('v10r-hybrid', mix);
		const after = evaluate('v10r-hybrid', mix, { requestsPerSessionFactor: 0.5 });
		expect(resource(after, 'vercel-cdn-requests')?.headroomFactor?.value).toBeGreaterThan(
			resource(before, 'vercel-cdn-requests')?.headroomFactor?.value ?? 0,
		);
		expect(after.economics.month.total ?? 0).toBeLessThan(before.economics.month.total ?? 0);
		expect(after.evolution.levers).toEqual([
			{ lever: 'requestsPerSessionFactor', value: 0.5, strategy: 'remove-work' },
		]);
	});

	it('batching background writes brings the database under its quota without a plan change', () => {
		const before = evaluate('v10r-hybrid', mixOf(1000));
		const after = evaluate('v10r-hybrid', mixOf(1000), { backgroundQueriesFactor: 0.2 });
		expect(resource(before, 'neon-free-compute')?.utilisation?.value).toBeGreaterThan(1);
		expect(resource(after, 'neon-free-compute')?.utilisation?.value).toBeLessThan(1);
	});

	it('an edge cache moves renders to the CDN where they are shared, and changes nothing where pages are files', () => {
		const mix = mixOf(1e5);
		const renders = evaluate('full-stack', mix);
		const cached = evaluate('full-stack', mix, { edgeCacheShare: 1 });
		const runs = (evaluation: ScaleEvaluation) =>
			evaluation.flow.flows.filter((flow) => flow.tier === 'function').reduce((sum, flow) => sum + flow.perMonth, 0);
		expect(runs(cached)).toBeCloseTo(runs(renders) * 0.25, 6);
		expect(evaluate('v10r-hybrid', mix, { edgeCacheShare: 1 }).flow).toEqual(evaluate('v10r-hybrid', mix).flow);
	});

	it('adding hosts (horizontal) and cores (vertical) both lower peak host utilisation proportionally', () => {
		const mix = mixOf(1e7, {}, 20);
		const base = resource(evaluate('independently-scaled', mix), 'host-cpu-at-peak')?.utilisation?.value ?? 0;
		const wide = resource(evaluate('independently-scaled', mix, { hostsPerRegion: 6 }), 'host-cpu-at-peak');
		const tall = resource(evaluate('independently-scaled', mix, { coresPerHost: 2 }), 'host-cpu-at-peak');
		expect(wide?.utilisation?.value).toBeCloseTo(base / 2, 9);
		expect(tall?.utilisation?.value).toBeCloseTo(base / 2, 9);
	});
});

describe('scale evaluation: bottleneck and evolution', () => {
	it('names the first resource to bind, and every candidate when uncertainty bands overlap', () => {
		const evaluation = evaluate('minimal-static', mixOf(1e5));
		expect(evaluation.capacity.bottleneck?.resource).toBe('vercel-cdn-requests');
		expect(evaluation.capacity.bottleneck?.candidates).toContain('vercel-cdn-requests');
		expect(evaluation.capacity.bottleneck?.binding).toBe(false);
		const none = evaluate('minimal-static', mixOf(0));
		expect(none.capacity.bottleneck).toBeNull();
	});

	it('reads transition criteria against computed measures, simplifying and expanding alike', () => {
		const evaluation = evaluate('v10r-hybrid', mixOf(1e4));
		const directions = new Set(evaluation.evolution.criteria.map((criterion) => criterion.direction));
		expect(directions).toEqual(new Set(['expands', 'simplifies']));
		const awake = evaluation.evolution.criteria.find((criterion) => criterion.measure === 'database-awake-percent');
		expect(awake?.position).toBe('within');
		const sessions = evaluation.evolution.criteria.find(
			(criterion) => criterion.measure === 'reading-sessions-per-month',
		);
		expect(sessions?.direction).toBe('simplifies');
		expect(sessions?.position).toBe('above');
		for (const criterion of evaluation.evolution.criteria) {
			if (!criterion.measure || !criterion.range) expect(criterion.position).toBeNull();
		}
	});

	it('never returns a user count: headroom is a factor of the configured demand', () => {
		const evaluation = evaluate('v10r-hybrid', mixOf(1e4));
		for (const entry of evaluation.capacity.resources) {
			if (entry.headroomFactor) expect(entry.headroomFactor.unit).toBe('× the configured demand');
		}
	});
});

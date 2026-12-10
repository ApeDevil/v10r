import { describe, expect, it } from 'vitest';
import registry from '../registry.json' with { type: 'json' };
import { parseArchitectureFile, stringifyArchitectureFile } from './architecture-model.ts';
import { CAPACITY_EVIDENCE_KINDS, PROVIDER_ALLOWANCES } from './capacity-evidence.ts';
import {
	awakeShare,
	computeHoursAMonth,
	coresNeeded,
	inFlight,
	peakUnits,
	queriesADayAtQuota,
	queriesADayForShare,
	relativeCapacity,
	roundTripFloorMs,
} from './capacity-laws.ts';
import {
	backgroundComputeHours,
	CAPACITY_TRANSITIONS,
	NEON_AFFORDABLE_AWAKE_SHARE,
	NEON_QUOTA_QUERIES_A_DAY,
	sessionsAtRequestAllowance,
	transitionsOf,
} from './capacity-transitions.ts';
import { checkArchitecture } from './checks.ts';
import { DECISION_CATALOG } from './decision-catalog.ts';
import {
	operationalComplexity,
	PRICED_COST_UNITS,
	REFERENCE_ARCHITECTURE_IDS,
	referenceArchitectures,
	UNPRICED_COST_UNITS,
} from './reference-architectures.ts';
import { CAPACITY_CONSTRAINTS, SCALING_STRATEGIES, SCALING_STRATEGY_IDS } from './scaling-strategies.ts';

const architectures = referenceArchitectures();
const patternIds = new Set((registry as { patterns: { id: string }[] }).patterns.map((entry) => entry.id));
const decisionIds = new Set(DECISION_CATALOG.decisions.map((decision) => decision.id));

describe('reference architectures', () => {
	it('are the six profiles, in their declared order, exactly one of them current', () => {
		expect(architectures.map((entry) => entry.id)).toEqual([...REFERENCE_ARCHITECTURE_IDS]);
		expect(architectures.filter((entry) => entry.current).map((entry) => entry.id)).toEqual(['v10r-hybrid']);
	});

	it('are valid architecture files that round-trip byte-stably through the strict parser', () => {
		for (const { model } of architectures) {
			const text = stringifyArchitectureFile({ model });
			const parsed = parseArchitectureFile(text);
			expect(parsed.ok, `${model.id}: ${JSON.stringify(parsed.ok ? [] : parsed.issues)}`).toBe(true);
			if (parsed.ok) expect(stringifyArchitectureFile(parsed.file)).toBe(text);
		}
	});

	it('mark every component deployed or hypothetical, and nothing else', () => {
		for (const entry of architectures) {
			expect(Object.keys(entry.realization).sort()).toEqual(entry.model.nodes.map((node) => node.id).sort());
		}
		const current = architectures.find((entry) => entry.current);
		expect(Object.values(current?.realization ?? {}).every((value) => value === 'deployed')).toBe(true);
		for (const id of ['independently-scaled', 'multi-region'] as const) {
			const entry = architectures.find((candidate) => candidate.id === id);
			expect(Object.values(entry?.realization ?? {})).toContain('hypothetical');
		}
	});

	it('raise no error the profile has not accepted with a reason, and accept nothing the checks do not raise', () => {
		for (const entry of architectures) {
			const findings = checkArchitecture(entry.model);
			const accepted = new Set(entry.acceptedFindings.map((item) => `${item.code} ${item.subject}`));
			const errors = findings.filter((item) => item.severity === 'error').map((item) => `${item.code} ${item.subject}`);
			expect(
				errors.filter((key) => !accepted.has(key)),
				entry.id,
			).toEqual([]);
			const raised = new Set(findings.map((item) => `${item.code} ${item.subject}`));
			for (const item of entry.acceptedFindings) {
				expect(raised.has(`${item.code} ${item.subject}`), `${entry.id}: stale ${item.code}`).toBe(true);
				expect(item.reason.length).toBeGreaterThan(20);
			}
		}
	});

	it('link only patterns in the registry and decisions in the catalogue', () => {
		for (const entry of architectures) {
			for (const node of entry.model.nodes) {
				for (const pattern of node.patterns)
					expect(patternIds.has(pattern), `${entry.id}/${node.id}: ${pattern}`).toBe(true);
				for (const decision of node.decisions) expect(decisionIds.has(decision), `${entry.id}/${node.id}`).toBe(true);
			}
		}
	});

	it('state flows, fits, misfits, failures, assumptions and an evidence kind for every number', () => {
		const units = new Set<string>([...PRICED_COST_UNITS, ...UNPRICED_COST_UNITS]);
		const allowances = new Set(PROVIDER_ALLOWANCES.map((allowance) => allowance.id));
		for (const entry of architectures) {
			expect(entry.flows.request && entry.flows.data && entry.flows.compute, entry.id).toBeTruthy();
			for (const list of [entry.fits, entry.misfits, entry.capabilities, entry.failures, entry.assumptions]) {
				expect(list.length, entry.id).toBeGreaterThan(0);
			}
			expect(CAPACITY_EVIDENCE_KINDS).toContain(entry.sessionWork.basis);
			expect(CAPACITY_EVIDENCE_KINDS).toContain(entry.standing.basis);
			for (const unit of entry.costUnits) expect(units.has(unit), `${entry.id}: ${unit}`).toBe(true);
			for (const id of entry.allowances) expect(allowances.has(id)).toBe(true);
		}
	});

	it('count operational complexity from the model: more standing infrastructure, more to run', () => {
		const counts = Object.fromEntries(architectures.map((entry) => [entry.id, operationalComplexity(entry)]));
		expect(counts['minimal-static'].standingUnits).toBe(0);
		expect(counts['minimal-static'].hypotheticalComponents).toBe(0);
		expect(counts['multi-region'].standingUnits).toBeGreaterThan(counts['independently-scaled'].standingUnits);
		expect(counts['multi-region'].regions).toBe(2);
		expect(counts['v10r-hybrid'].managedDependencies).toBeGreaterThan(counts['full-stack'].managedDependencies);
	});
});

describe('scaling strategies', () => {
	it('cover every strategy once, with triggers, costs, risks, counterexamples and a reverse path', () => {
		expect(SCALING_STRATEGIES.map((strategy) => strategy.id)).toEqual([...SCALING_STRATEGY_IDS]);
		for (const strategy of SCALING_STRATEGIES) {
			for (const list of [strategy.triggers, strategy.costs, strategy.risks, strategy.counterexamples]) {
				expect(list.length, strategy.id).toBeGreaterThan(0);
			}
			expect(strategy.reverse.length).toBeGreaterThan(10);
			expect(strategy.answers.every((constraint) => CAPACITY_CONSTRAINTS.includes(constraint))).toBe(true);
			for (const alternative of strategy.alternatives) {
				expect(SCALING_STRATEGY_IDS).toContain(alternative);
				expect(alternative).not.toBe(strategy.id);
			}
			for (const pattern of strategy.patterns) expect(patternIds.has(pattern), `${strategy.id}: ${pattern}`).toBe(true);
			expect(CAPACITY_EVIDENCE_KINDS).toContain(strategy.basis);
		}
	});
});

describe('capacity transitions', () => {
	it('join existing profiles with existing strategies, and every criterion says how it was derived', () => {
		for (const transition of CAPACITY_TRANSITIONS) {
			expect(REFERENCE_ARCHITECTURE_IDS).toContain(transition.from);
			expect(REFERENCE_ARCHITECTURE_IDS).toContain(transition.to);
			expect(transition.from).not.toBe(transition.to);
			for (const strategy of transition.strategies) expect(SCALING_STRATEGY_IDS).toContain(strategy);
			expect(transition.criteria.length).toBeGreaterThan(0);
			expect(transition.reverseWhen.length).toBeGreaterThan(0);
			for (const criterion of transition.criteria) {
				expect(CAPACITY_CONSTRAINTS).toContain(criterion.constraint);
				expect(CAPACITY_EVIDENCE_KINDS).toContain(criterion.kind);
				expect(criterion.derivation.length).toBeGreaterThan(10);
				if (criterion.range) {
					expect(Number.isFinite(criterion.range.low) && Number.isFinite(criterion.range.high)).toBe(true);
					expect(criterion.range.low).toBeLessThanOrEqual(criterion.range.high);
				}
			}
		}
	});

	it('never states a user count or a guarantee', () => {
		const text = JSON.stringify(CAPACITY_TRANSITIONS).toLowerCase();
		for (const phrase of ['max users', 'maximum users', 'guaranteed', 'supports up to'])
			expect(text).not.toContain(phrase);
		for (const transition of CAPACITY_TRANSITIONS) {
			for (const criterion of transition.criteria) expect(criterion.range?.unit ?? '').not.toMatch(/\busers?\b/);
		}
	});

	it('give every profile a way in or out, and the simpler profiles a way back', () => {
		for (const id of REFERENCE_ARCHITECTURE_IDS) {
			const { leaving, entering } = transitionsOf(id);
			expect(leaving.length + entering.length, id).toBeGreaterThan(0);
		}
		expect(transitionsOf('minimal-static').entering.map((t) => t.from)).toContain('v10r-hybrid');
		expect(transitionsOf('independently-scaled').entering.map((t) => t.from)).toContain('multi-region');
	});
});

describe('capacity laws', () => {
	it('derive the Neon Free duty-cycle threshold of #84: a few hundred random queries a day', () => {
		// 744-hour month (December): 100 CU-h at 0.25 CU affords 400 awake hours = 53.8 %.
		const december = queriesADayAtQuota(100, 0.25, 5, 744);
		expect(december).toBeGreaterThan(215);
		expect(december).toBeLessThan(230);
		expect(computeHoursAMonth(awakeShare(december), 0.25, 744)).toBeCloseTo(100, 6);
		expect(NEON_QUOTA_QUERIES_A_DAY).toBeGreaterThan(december);
		expect(NEON_AFFORDABLE_AWAKE_SHARE).toBeCloseTo(100 / (0.25 * 730), 10);
	});

	it('back the observed 59 % awake share out into a background floor that already exceeds the quota', () => {
		const floor = queriesADayForShare(0.59);
		expect(floor).toBeGreaterThan(250);
		expect(floor).toBeLessThan(265);
		expect(backgroundComputeHours(floor).cuHours).toBeGreaterThan(100);
		expect(awakeShare(floor)).toBeCloseTo(0.59, 6);
	});

	it('bound the edges: no queries sleep, an unreachable quota is Infinity', () => {
		expect(awakeShare(0)).toBe(0);
		expect(queriesADayAtQuota(1000, 0.25, 5, 730)).toBe(Number.POSITIVE_INFINITY);
		expect(queriesADayForShare(0)).toBe(0);
	});

	it('apply Little’s law, utilisation, the USL and the propagation floor as written', () => {
		expect(inFlight(100, 250)).toBe(25);
		expect(coresNeeded(60, 30, 0.6)).toBeCloseTo(3, 10);
		expect(() => coresNeeded(1, 1, 0)).toThrow();
		expect(relativeCapacity(1, 0.1, 0.01)).toBe(1);
		expect(relativeCapacity(8, 0, 0)).toBe(8);
		const peak = peakUnits(0.05, 0.001);
		expect(relativeCapacity(Math.round(peak), 0.05, 0.001)).toBeGreaterThan(
			relativeCapacity(Math.round(peak) * 3, 0.05, 0.001),
		);
		expect(peakUnits(0.1, 0)).toBe(Number.POSITIVE_INFINITY);
		expect(roundTripFloorMs(16_500)).toBe(165);
	});

	it('put the CDN request allowance at about 6,600 v10r sessions (#84)', () => {
		expect(Math.round(sessionsAtRequestAllowance(151))).toBe(6623);
		expect(sessionsAtRequestAllowance(0)).toBe(Number.POSITIVE_INFINITY);
	});
});

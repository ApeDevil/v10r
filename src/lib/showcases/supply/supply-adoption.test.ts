import { describe, expect, it } from 'vitest';
import {
	ADOPTION_DECISIONS,
	type AdoptionDecision,
	adviseAdoption,
	type SupplyConditions,
	type SupplyGroup,
} from './supply-adoption.ts';
import { BROADBAND, SUPPLY_ADOPTION_CASES } from './supply-adoption-cases.ts';
import { SLOW_PHONE } from './supply-adoption-examples.ts';
import adoptionRules from './supply-adoption-rules.json';

function caseNamed(id: string) {
	const found = SUPPLY_ADOPTION_CASES.find((entry) => entry.id === id);
	if (!found) throw new Error(`no adoption case ${id}`);
	return found;
}

function outcomes(group: SupplyGroup, conditions: SupplyConditions) {
	return adviseAdoption([group], conditions).overall;
}

describe('adoption cases', () => {
	it.each(SUPPLY_ADOPTION_CASES.map((entry) => [entry.id, entry] as const))('%s', (_id, entry) => {
		const result = adviseAdoption(entry.groups, entry.conditions);
		expect(result.overall).toMatchObject(entry.overall);
		entry.rules.forEach((expected, index) => {
			for (const [decision, rule] of Object.entries(expected))
				expect(result.groups[index].advice[decision as AdoptionDecision].rule).toBe(rule);
		});
		for (const [decision, names] of Object.entries(entry.measure ?? {}))
			expect(result.groups[0].advice[decision as AdoptionDecision].measure).toEqual(names);
	});

	it('names what to measure whenever it asks for a measurement, and what an adoption adds', () => {
		for (const entry of SUPPLY_ADOPTION_CASES)
			for (const group of adviseAdoption(entry.groups, entry.conditions).groups)
				for (const advice of Object.values(group.advice)) {
					if (advice.outcome === 'measure-first') expect(advice.measure, entry.id).not.toEqual([]);
					if (advice.outcome === 'adopt') expect(advice.obligations, entry.id).not.toEqual([]);
					expect(adoptionRules.rules[advice.rule].decision).toBe(advice.decision);
				}
	});

	it('exercises every rule', () => {
		const fired = new Set(
			SUPPLY_ADOPTION_CASES.flatMap((entry) =>
				adviseAdoption(entry.groups, entry.conditions).groups.flatMap((group) =>
					Object.values(group.advice).map((advice) => advice.rule as string),
				),
			),
		);
		expect(Object.keys(adoptionRules.rules).filter((rule) => !fired.has(rule))).toEqual([]);
	});
});

describe('the decisions are independent', () => {
	const {
		groups: [base],
		conditions,
	} = caseNamed('heavy-rare');
	const before = outcomes(base, conditions);
	const changes: [AdoptionDecision, Partial<SupplyGroup>][] = [
		['data', { dataKb: 500 }],
		['initialization', { initializationMs: 100, today: { ...base.today, initialization: 'startup' } }],
		['suspension', { hiddenWorkMsPerMinute: 200, today: { ...base.today, suspension: 'keeps-working' } }],
		['memory', { memoryMb: 40 }],
		['code', { usageProbability: 1 }],
	];

	it.each(changes)('only %s answers to its own input', (decision, change) => {
		const after = outcomes({ ...base, ...change }, conditions);
		expect(ADOPTION_DECISIONS.filter((name) => after[name] !== before[name])).toEqual([decision]);
	});
});

describe('uncertainty', () => {
	const {
		groups: [heavy],
		conditions,
	} = caseNamed('heavy-rare');

	it('has no size threshold: one size gets different answers on different links and use', () => {
		const tools = { ...caseNamed('near-tie').groups[0], codeKb: 15 };
		const patient = { ...SLOW_PHONE, firstUseBudgetMs: 1000 };
		expect(outcomes(tools, patient).code).toBe('adopt');
		expect(outcomes(tools, { ...BROADBAND, firstUseBudgetMs: 1000 }).code).toBe('leave-unchanged');
		expect(outcomes({ ...tools, usageProbability: 0.5 }, patient).code).toBe('leave-unchanged');
	});

	it('turns an unmeasured activation overhead into a question only when it could flip the answer', () => {
		const frequent = { ...heavy, codeKb: 20, usageProbability: 0.2, repeatUses: 5 };
		expect(outcomes({ ...frequent, activationOverheadMs: 0 }, conditions).code).toBe('adopt');
		const unmeasured = adviseAdoption([{ ...frequent, activationOverheadMs: null }], conditions).groups[0].advice.code;
		expect(unmeasured.outcome).toBe('measure-first');
		expect(unmeasured.measure).toEqual(['activationOverheadMs']);
	});

	it('a wider range never yields a firmer answer than a point inside it', () => {
		for (const usage of [0.01, 0.05, 0.2, 0.5, 0.9, 1]) {
			const wide = outcomes({ ...heavy, usageProbability: [0, 1] }, conditions).code;
			const narrow = outcomes({ ...heavy, usageProbability: usage }, conditions).code;
			expect([narrow, 'measure-first']).toContain(wide);
		}
	});

	it('rejects impossible inputs', () => {
		expect(() => adviseAdoption([{ ...heavy, usageProbability: 1.2 }], conditions)).toThrow('usageProbability');
		expect(() => adviseAdoption([{ ...heavy, codeKb: -1 }], conditions)).toThrow('codeKb');
		expect(() => adviseAdoption([{ ...heavy, codeKb: [9, 3] }], conditions)).toThrow('codeKb');
		expect(() => adviseAdoption([{ ...heavy, units: 0 }], conditions)).toThrow('units');
		expect(() => adviseAdoption([heavy], { ...conditions, downloadKbps: 0 })).toThrow('downloadKbps');
		expect(() => adviseAdoption([], conditions)).toThrow('groups');
	});
});

describe('strategy estimates', () => {
	it('trades startup against first use, and hybrid only differs when tools differ in use', () => {
		const { groups, conditions } = caseNamed('mixed-portfolio');
		const { eager, lazy, adaptive, hybrid } = adviseAdoption(groups, conditions).strategies;
		if (!eager || !lazy || !adaptive || !hybrid) throw new Error('every strategy is known here');
		expect(eager.firstUseWaitMs).toEqual([0, 0]);
		expect(lazy.startupKb).toEqual([0, 0]);
		expect(adaptive.sessionKb).toEqual(lazy.sessionKb);
		expect(hybrid.startupKb).toEqual([20, 20]);
		expect(hybrid.sessionWaitMs[1]).toBeLessThan(Math.min(eager.sessionWaitMs[0], lazy.sessionWaitMs[0]));
	});

	it('ranks eager first when everything is used and leaves unknown totals unbounded', () => {
		const full = caseNamed('full-utilization');
		const known = adviseAdoption(full.groups, full.conditions).strategies;
		expect(known.eager?.sessionWaitMs[1]).toBeLessThan(known.lazy?.sessionWaitMs[0] ?? 0);
		const nothing = caseNamed('nothing-known');
		const unknown = adviseAdoption(nothing.groups, nothing.conditions).strategies;
		expect(unknown.hybrid).toBeNull();
		expect(unknown.eager?.startupKb).toEqual([0, Number.POSITIVE_INFINITY]);
	});
});

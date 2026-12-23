import { describe, expect, it } from 'vitest';
import { locales } from '#lib/i18n/index.ts';
import { ADOPTION_DECISIONS, type AdoptionDecision, adviseAdoption, type PortfolioAdvice } from './supply-adoption.ts';
import { SUPPLY_ADOPTION_CASES } from './supply-adoption-cases.ts';
import { draftConditions, draftGroup, readConditions, readGroup } from './supply-adoption-form.ts';
import adoptionRules from './supply-adoption-rules.json';
import en from './supply-adoption-words.en.json';
import { ADOPTION_LAYERS, adoptionPhrases } from './supply-adoption-words.ts';

const english = adoptionPhrases(en, 'en');
const [{ groups, conditions }] = SUPPLY_ADOPTION_CASES;
const group = draftGroup(groups[0], 'en');
const visit = draftConditions(conditions, 'en');

function adviceFor(changes: Partial<typeof group>, visitChanges: Partial<typeof visit> = {}) {
	const read = readGroup({ ...group, ...changes }, 'en');
	const readVisit = readConditions({ ...visit, ...visitChanges }, 'en');
	if (!read.value || !readVisit.value) throw new Error('the draft has problems');
	return adviseAdoption([read.value], readVisit.value);
}

describe.each(locales)('the matrix through the form in %s', (locale) => {
	it.each(SUPPLY_ADOPTION_CASES.map((entry) => [entry.id, entry] as const))('%s', (_id, entry) => {
		const readings = entry.groups.map((one) => readGroup(draftGroup(one, locale), locale));
		const visitReading = readConditions(draftConditions(entry.conditions, locale), locale);
		expect(readings.map(({ value }) => value)).toEqual(entry.groups);
		expect(visitReading.value).toEqual(entry.conditions);
	});
});

describe('typed inputs', () => {
	it('reads numbers, ranges and percentages', () => {
		expect(readGroup({ ...group, codeKb: ' 4.3 – 6.7 ', usageProbability: '7' }, 'en').value).toMatchObject({
			codeKb: [4.3, 6.7],
			usageProbability: 0.07,
		});
		expect(readGroup({ ...group, codeKb: '.5', usageProbability: '0-100' }, 'en').value).toMatchObject({
			codeKb: 0.5,
			usageProbability: [0, 1],
		});
	});

	it('takes the decimal mark of the page language and refuses the other one', () => {
		for (const locale of ['de', 'ru'] as const) {
			expect(readGroup({ ...group, codeKb: '4,3-6,7' }, locale).value?.codeKb).toEqual([4.3, 6.7]);
			expect(readGroup({ ...group, codeKb: '1.600' }, locale).problems).toEqual({ codeKb: 'not-a-number' });
		}
	});

	it('takes an empty estimate as unknown and says so', () => {
		const read = readGroup({ ...group, usageProbability: '  ', editsSurvive: 'unknown' }, 'en');
		expect(read.value).toMatchObject({ usageProbability: null, editsSurvive: null });
		expect(read.missing).toEqual(['usageProbability', 'editsSurvive']);
		expect(readConditions({ ...visit, firstUseBudgetMs: '' }, 'en').missing).toEqual(['firstUseBudgetMs']);
	});

	it.each([
		['codeKb', '4,3', 'not-a-number'],
		['codeKb', '-1', 'not-a-number'],
		['codeKb', 'heavy', 'not-a-number'],
		['codeKb', '1e5', 'not-a-number'],
		['codeKb', '9'.repeat(400), 'not-a-number'],
		['codeKb', '9-3', 'order'],
		['usageProbability', '101', 'over-100'],
		['usageProbability', '50-120', 'over-100'],
		['units', '', 'missing'],
		['units', '0', 'above-zero'],
		['units', '2.5', 'whole-number'],
		['units', '2-3', 'one-number'],
	] as const)('refuses %s %s', (name, text, problem) => {
		const read = readGroup({ ...group, [name]: text }, 'en');
		expect(read.value).toBeNull();
		expect(read.problems).toEqual({ [name]: problem });
	});

	it('accepts a link without delay, as the rules do', () => {
		expect(readConditions({ ...visit, roundTripMs: '0' }, 'en').value?.roundTripMs).toBe(0);
		expect(adviceFor({}, { roundTripMs: '0' }).outsideEvidence).toEqual(['roundTripMs']);
	});

	it('refuses an impossible visit', () => {
		const read = readConditions(
			{
				...visit,
				downloadKbps: '0',
				cpuSlowdown: '',
				roundTripMs: '40-150',
				firstUseBudgetMs: '100-300',
			},
			'en',
		);
		expect(read.value).toBeNull();
		expect(read.problems).toEqual({
			downloadKbps: 'above-zero',
			cpuSlowdown: 'missing',
			roundTripMs: 'one-number',
			firstUseBudgetMs: 'one-number',
		});
	});
});

describe('boundaries', () => {
	const { startupWinsUpTo, onDemandWinsFrom, hiddenWorkNoise } = adoptionRules.limits;

	it('changes the code answer exactly at the two limits', () => {
		const rare = { ...group, units: '10', usageProbability: '20', sharedKb: '0', repeatUses: '0' };
		const patient = { ...visit, firstUseBudgetMs: '100000' };
		const answers = Array.from({ length: 200 }, (_, step) => {
			const one = adviceFor({ ...rare, codeKb: String((step + 1) / 5) }, patient).groups[0];
			return { ratio: one.waitRatio[0], rule: one.advice.code.rule };
		});
		for (const { ratio, rule } of answers)
			expect(rule, String(ratio)).toBe(
				ratio <= startupWinsUpTo.value
					? 'code-startup-cheaper'
					: ratio < onDemandWinsFrom.value
						? 'code-near-tie'
						: 'code-on-demand-cheaper',
			);
		expect(new Set(answers.map(({ rule }) => rule)).size).toBe(3);
	});

	it('stops hidden work only above the noise and keeps the instance', () => {
		const reopened = { suspensionToday: 'keeps-working', repeatUses: '10', initializationMs: '10' };
		const at = (work: number) => adviceFor({ ...reopened, hiddenWorkMsPerMinute: String(work) }).groups[0].advice;
		expect(at(hiddenWorkNoise.value).suspension.outcome).toBe('leave-unchanged');
		const above = at(hiddenWorkNoise.value + 1);
		expect(above.suspension).toMatchObject({ outcome: 'adopt', choice: 'stops' });
		expect(above.memory).toMatchObject({ outcome: 'leave-unchanged', choice: 'kept' });
	});
});

describe('words', () => {
	it('shows every decision once', () => {
		const shown = ADOPTION_LAYERS.flatMap(({ decisions }) => decisions);
		expect([...shown].sort()).toEqual([...ADOPTION_DECISIONS].sort());
	});

	it('names every input a rule can ask for or refuse on', () => {
		for (const entry of SUPPLY_ADOPTION_CASES) {
			const advised = adviseAdoption(entry.groups, entry.conditions);
			const names = advised.groups.flatMap(({ advice }) =>
				Object.values(advice).flatMap((one) =>
					one.rule === 'code-own-run-regressed' ? [] : [...one.measure, ...one.fixFirst],
				),
			);
			for (const name of [...names, ...advised.outsideEvidence]) expect(english.measure(name), name).not.toBe(name);
		}
	});

	it('writes ranges and never prints infinity', () => {
		expect(english.span([4.3, 6.7], 'KB')).toBe('4.3 to 6.7 KB');
		expect(english.span([12, 12], 'ms')).toBe('12 ms');
		expect(english.span([0, Number.POSITIVE_INFINITY])).toBe('unknown');
		expect(english.span([5, Number.POSITIVE_INFINITY], 'ms')).toBe('5 ms or more');
		expect(english.span([Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY])).toBe('unknown');
	});

	it('mentions each decision once in the summary', () => {
		const overall = Object.fromEntries(
			ADOPTION_DECISIONS.map((name: AdoptionDecision) => [
				name,
				name === 'code' ? 'partial-adoption' : 'leave-unchanged',
			]),
		) as PortfolioAdvice['overall'];
		expect(english.overall(overall)).toBe(
			'Change for some tools: code supply. Keep: discovery, data supply, initialization, suspension, open instance, stored copies.',
		);
	});
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boundedClasses, readCensus } from '#lib/ced/movement-census.ts';
import budgets from '#lib/server/perf/budgets.json' with { type: 'json' };
import {
	COST_ADOPTION_SOURCE,
	COST_DISCIPLINE_SOURCE,
	COST_INVENTORY_SOURCE,
	COST_SAFETY_SOURCE,
	readAdoptionCases,
	readCostDiscipline,
	readDataLenses,
	readFindings,
	readIncident,
	readMeasuredWalks,
} from './cost-discipline';

const canonical = readFileSync(COST_DISCIPLINE_SOURCE, 'utf8');

describe('readCostDiscipline', () => {
	it('reads the credo, the model, the growth classes and the seven questions from the canonical page', () => {
		const discipline = readCostDiscipline(canonical);
		expect(discipline.credo).toMatch(/^Eliminate unnecessary work\. .*Verify cost efficiency\.$/);
		expect(discipline.model).toContain('demand × amplification');
		expect(discipline.steps.map((step) => step.step)).toEqual(['eliminate', 'minimize', 'bound', 'verify']);
		expect(discipline.steps.flatMap((step) => step.questions.map((question) => question.name))).toEqual([
			'Elimination',
			'Reuse',
			'Placement',
			'Reduction',
			'Containment',
			'Degradation',
			'Verification',
		]);
		for (const question of discipline.steps.flatMap((step) => step.questions)) {
			expect(question.question).toMatch(/\?$/);
			expect(question.answer.length).toBeGreaterThan(20);
		}
		expect(discipline.growth[0]).toMatchObject({ growth: '0', defect: false });
		expect(discipline.growth.filter((row) => row.defect)).toHaveLength(3);
		const crawlable = discipline.contracts.find((row) => row.where.includes('CRAWLABLE_QUERY'));
		expect(crawlable?.heldBy).toContain('crawlable-address.gate.test.ts');
		expect(discipline.contracts.length).toBeGreaterThan(5);
	});

	it('refuses a page whose contract table no longer reads', () => {
		const empty = canonical.replace('| What is declared |', '| Declared |');
		expect(() => readCostDiscipline(empty)).toThrow(/contracts/);
	});

	it('refuses a page that no longer has seven questions', () => {
		const six = canonical.replace(/\n7\. \*\*Verification[\s\S]*?\n\n/, '\n\n');
		expect(() => readCostDiscipline(six)).toThrow(/questions 1–7/);
	});

	it('refuses a page without the credo', () => {
		expect(() => readCostDiscipline(canonical.replace(/^> .*$/gm, ''))).toThrow(/credo/);
	});
});

describe('the cost evidence', () => {
	const read = (path: string) => readFileSync(path, 'utf8');

	it('reads the local crawl measurement, carrying a walk down its rows', () => {
		const walks = readMeasuredWalks(canonical);
		expect(walks[0]).toMatchObject({ walk: 'Honours robots', phase: 'before', runs: 5688, cpuSeconds: 199.5 });
		expect(walks.at(-1)).toMatchObject({ walk: 'Honours nothing', phase: 'after, readings in the file' });
		expect(walks.every((walk) => walk.megabytes > 0)).toBe(true);
	});

	it('reads the incident as billed', () => {
		const periods = readIncident(read(COST_SAFETY_SOURCE));
		expect(periods[0]).toMatchObject({ invocations: 1_790_000, cpuHours: 19.9, transferGb: 40.9, billedUsd: 15.53 });
		expect(periods.length).toBeGreaterThanOrEqual(4);
	});

	it('reads every finding of the inventory with its grade and state', () => {
		const findings = readFindings(read(COST_INVENTORY_SOURCE));
		expect(findings[0]).toMatchObject({ number: 1, severity: 'critical', state: 'fixed' });
		expect(findings.map((finding) => finding.number)).toEqual(findings.map((_, index) => index + 1));
		expect(new Set(findings.map((finding) => finding.state))).toEqual(new Set(['fixed', 'accepted', 'open']));
	});

	it('reads the adopting projects as cases, linking only a public source', () => {
		const cases = readAdoptionCases(read(COST_ADOPTION_SOURCE));
		expect(cases.length).toBeGreaterThanOrEqual(5);
		expect(cases.every((entry) => entry.scope.length > 0 && !/\]\(/.test(entry.case))).toBe(true);
		const linked = cases.filter((entry) => entry.href !== null);
		expect(linked.every((entry) => entry.href?.startsWith('https://github.com/'))).toBe(true);
		expect(linked.length).toBeLessThan(cases.length);
	});

	it('refuses a table of figures that no longer reads', () => {
		expect(() => readIncident(read(COST_SAFETY_SOURCE).replace('$15.53', 'unknown'))).toThrow(/figures/);
	});
});

describe('readDataLenses', () => {
	it('reads the two lenses, the measured page view and the shared trade-offs from the canonical page', () => {
		const { lenses, census, tradeoffs } = readDataLenses(canonical);
		expect(lenses.map((row) => row.aspect)).toContain('Question');
		expect(census.find((row) => row.byteClass === 'data')).toMatchObject({
			neededBy: 'opening the palette',
			encodedKb: null,
		});
		expect(tradeoffs.map((row) => row.tradeoff)).toContain('Compression level');
	});

	it('finds in the measured view what the inventory records: the shard before use, four classes under no ceiling', () => {
		const reading = readCensus(readDataLenses(canonical).census, boundedClasses(budgets.ceilings));
		expect(reading.movedBeforeUse.map((row) => row.name)).toEqual(['Search shard (/api/search-index/en)']);
		expect(reading.unbounded).toEqual(['data', 'font', 'image', 'icon']);
		expect(reading.encodedComplete).toBe(false);
	});

	it('refuses a measured size that no longer reads', () => {
		expect(() => readDataLenses(canonical.replace('| 622.7 |', '| about 600 |'))).toThrow(/KB/);
	});
});

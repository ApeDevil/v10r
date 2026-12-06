import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COST_DISCIPLINE_SOURCE, readCostDiscipline } from './cost-discipline';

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

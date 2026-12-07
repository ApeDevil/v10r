import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	COST_DISCIPLINE_SOURCE,
	COST_INVENTORY_SOURCE,
	readCostDiscipline,
	readFindings,
} from '#lib/server/docs/cost-discipline.ts';
import { AMPLIFICATION_EXAMPLES } from './amplification.ts';
import { contractKind, EXPOSURE_MODES } from './exposure.ts';

const findings = readFindings(readFileSync(COST_INVENTORY_SOURCE, 'utf8'));
const discipline = readCostDiscipline(readFileSync(COST_DISCIPLINE_SOURCE, 'utf8'));

describe('the cost-exposure map', () => {
	it('places every finding of the inventory, and names only findings it has', () => {
		const placed = new Set(EXPOSURE_MODES.flatMap((mode) => mode.findings));
		expect(findings.filter((finding) => !placed.has(finding.number)).map((finding) => finding.number)).toEqual([]);
		expect([...placed].filter((number) => !findings.some((finding) => finding.number === number))).toEqual([]);
	});

	it('names contracts the canonical table declares', () => {
		for (const word of EXPOSURE_MODES.flatMap((mode) => mode.contracts))
			expect(
				discipline.contracts.some((row) => row.where.includes(word)),
				word,
			).toBe(true);
	});

	it('illustrates every amplification example once', () => {
		const examples = EXPOSURE_MODES.flatMap((mode) => (mode.example ? [mode.example] : []));
		expect(examples.sort()).toEqual(AMPLIFICATION_EXAMPLES.map((example) => example.id).sort());
	});

	it('gives every contract of the canonical table a kind', () => {
		expect(discipline.contracts.filter((row) => contractKind(row.where) === null)).toEqual([]);
		expect(contractKind('`DYNAMIC_RENDER_BUDGET` (same file)')).toBe('budget');
		expect(contractKind('`browserQuery` in `REQUEST_STATE`')).toBe('admission');
	});
});

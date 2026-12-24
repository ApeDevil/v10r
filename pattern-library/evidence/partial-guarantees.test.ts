import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Registry } from '../schema.ts';
import { parseRegistry } from '../schema.ts';
import { MISSING_PROOFS, type PartialAssessment, partialGuarantees, partialReport } from './partial-guarantees.ts';
import type { VerificationProjection } from './projection.ts';
import { GAP_RISKS } from './verification-gaps.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const read = <T>(path: string) => JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as T;

const small = {
	patterns: [
		{
			id: 'parent',
			evidence: [
				{ id: 'unit', covers: [{ invariant: 'sampled' }, { invariant: 'new' }] },
				{ id: 'browser', covers: [{ invariant: 'sampled' }] },
			],
		},
		{ id: 'child', evidence: [] },
	],
} as unknown as Registry;
const smallProjection = {
	summary: { invariants: { partial: 2 } },
	records: {
		parent: {
			invariants: [
				{ invariant: 'parent#sampled', status: 'partial', inherited: false },
				{ invariant: 'parent#new', status: 'partial', inherited: false },
				{ invariant: 'parent#done', status: 'verified', inherited: false },
			],
			evidence: [
				{ evidence: 'parent/unit', decision: 'partially-verifies' },
				{ evidence: 'parent/browser', decision: 'stale' },
			],
		},
		child: { invariants: [{ invariant: 'parent#sampled', status: 'partial', inherited: true }], evidence: [] },
	},
} as unknown as VerificationProjection;

describe('partially verified guarantees', () => {
	const inventory = partialGuarantees(small, smallProjection, {
		'parent#sampled': { risk: 'high', missing: 'breadth', needed: 'Every a | b.' },
		'parent#done': { risk: 'low', missing: 'review' },
	});

	it('list each once at its origin, a claim nobody classified first', () => {
		expect(inventory.guarantees.map(({ invariant, missing }) => [invariant, missing])).toEqual([
			['parent#new', 'unassessed'],
			['parent#sampled', 'breadth'],
		]);
		expect(inventory.settled).toEqual(['parent#done']);
	});

	it('name the cited checks that need a run', () => {
		expect(inventory.guarantees.map(({ notCurrent }) => notCurrent)).toEqual([[], ['parent/browser']]);
		const report = partialReport(inventory);
		expect(report).toContain('| `parent#sampled` | high | breadth | Every a \\| b. | `parent/browser` |');
		expect(report).toContain('| high | 0 | 0 | 0 | 1 | 0 | 0 | 1 |');
		expect(report).toContain('no longer partial: `parent#done`');
	});
});

describe('the partial guarantees of the committed library', () => {
	const { registry } = parseRegistry(read('pattern-library/registry.json'));
	const projection = read<VerificationProjection>('pattern-library/evidence/verification-projection.json');
	const assessments = read<Record<string, PartialAssessment>>('pattern-library/evidence/partial-assessment.json');
	const { partial, guarantees } = partialGuarantees(registry as Registry, projection, assessments);

	it('reconcile with the published total', () => {
		expect(partial).toBeGreaterThan(0);
		expect(new Set(guarantees.map(({ invariant }) => invariant)).size).toBe(partial);
		expect(guarantees).toHaveLength(partial);
	});

	it('rest on assessments that name what a high risk needs and cite tests that exist', () => {
		for (const [invariant, { risk, missing, needed, test }] of Object.entries(assessments)) {
			expect(GAP_RISKS, invariant).toContain(risk);
			expect(MISSING_PROOFS, invariant).toContain(missing);
			if (risk === 'high') expect(needed, `${invariant}: a high risk names its evidence`).toBeTruthy();
			expect(missing === 'citation', `${invariant}: a citation names its test`).toBe(test !== undefined);
			if (test) expect(existsSync(join(ROOT, test)), `${invariant}: ${test}`).toBe(true);
		}
	});
});

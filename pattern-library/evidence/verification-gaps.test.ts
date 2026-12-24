import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Registry } from '../schema.ts';
import { parseRegistry } from '../schema.ts';
import type { PatternEvidence } from './evidence-model.ts';
import type { VerificationProjection } from './projection.ts';
import { buildProjection } from './projection.ts';
import { GAP_CAUSES, GAP_RISKS, type GapAssessment, gapReport, verificationGaps } from './verification-gaps.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const read = <T>(path: string) => JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as T;

const browserCheck = (id: string, invariant: string, partial?: string) => ({
	id,
	kind: 'browser-test',
	path: `tests/${id}.spec.ts`,
	covers: [{ invariant, ...(partial ? { partial } : {}) }],
	environments: ['browser'],
});
const small = {
	patterns: [
		{
			id: 'parent',
			kind: 'pattern',
			code: [{ path: 'src/parent.ts' }],
			invariants: [
				{ key: 'never-run', text: 'Shown by a check nobody ran.' },
				{ key: 'partly-covered', text: 'Shown in part by a check nobody ran.' },
				{ key: 'only-pictured', text: 'Shown on a page | without a check.' },
				{ key: 'judged', text: 'A judgment.' },
			],
			evidence: [
				browserCheck('whole', 'never-run'),
				browserCheck('part', 'partly-covered', 'one browser only'),
				{ ...browserCheck('picture', 'only-pictured'), kind: 'showcase' },
			],
		},
		{ id: 'child', kind: 'pattern', code: [], invariants: [], evidence: [] },
	],
} as unknown as Registry;
const smallProjection = buildProjection(
	small,
	{ format: 2, note: '', observations: [] },
	(_entry: PatternEvidence) => ({ identity: '0'.repeat(32), missing: [] }),
	(id) => (id === 'child' ? ['parent'] : []),
);
const gapsOf = (assessments: Record<string, GapAssessment>) => verificationGaps(small, smallProjection, assessments);

describe('verification gaps', () => {
	it('tell a check that did not run from a claim no check asserts', () => {
		const { gaps } = gapsOf({
			'parent#never-run': { risk: 'low', missing: 'assertion', needed: 'outdated advice' },
			'parent#judged': {
				risk: 'high',
				missing: 'review',
				needed: 'A recorded review.',
				conflict: 'It reads | otherwise.',
			},
		});
		expect(gaps.map(({ invariant, risk, cause }) => [invariant, risk, cause])).toEqual([
			['parent#only-pictured', 'unassessed', 'assertion'],
			['parent#partly-covered', 'unassessed', 'run'],
			['parent#judged', 'high', 'review'],
			['parent#never-run', 'low', 'run'],
		]);
		expect(gaps.find((gap) => gap.risk === 'high')?.conflict).toBe('It reads | otherwise.');
		const needed = Object.fromEntries(gaps.map((gap) => [gap.invariant, gap.needed]));
		expect(needed['parent#never-run']).toBe('Run `parent/whole` (playwright, not-run). A pass makes it verified.');
		expect(needed['parent#partly-covered']).toContain('A pass makes it partially verified.');
	});

	it('count an inherited guarantee once, at its origin, and list who inherits it without evidence', () => {
		const { totals, declared, inherited, gaps } = gapsOf({});
		expect(totals).toEqual({ verified: 0, partial: 0, unverified: 4, failing: 0 });
		expect(declared).toBe(4);
		expect(gaps.map((gap) => gap.record)).toEqual(['parent', 'parent', 'parent', 'parent']);
		expect(inherited).toHaveLength(4);
		expect(inherited).toContainEqual({ invariant: 'parent#judged', record: 'child', atOrigin: 'unverified' });
	});

	it('name assessments whose guarantee is no longer open', () => {
		const inventory = gapsOf({ 'parent#renamed': { risk: 'low' } });
		expect(inventory.settled).toEqual(['parent#renamed']);
		expect(gapReport(inventory)).toContain('no longer open: `parent#renamed`');
		expect(gapReport(gapsOf({ 'parent#judged': { risk: 'high', conflict: 'a | b' } }))).toContain(
			'**Conflict:** a \\| b',
		);
	});
});

describe('the gaps of the committed library', () => {
	const { registry } = parseRegistry(read('pattern-library/registry.json'));
	const projection = read<VerificationProjection>('pattern-library/evidence/verification-projection.json');
	const assessments = read<Record<string, GapAssessment>>('pattern-library/evidence/gap-assessment.json');
	const inventory = verificationGaps(registry as Registry, projection, assessments);

	it('reconcile with the published totals: every declared guarantee has one status, every unverified one is listed', () => {
		const { totals, declared, gaps } = inventory;
		expect(totals).toEqual(projection.summary.invariants);
		expect(Object.values(totals).reduce((sum, count) => sum + count, 0)).toBe(declared);
		expect(new Set(gaps.map((gap) => gap.invariant)).size).toBe(totals.unverified);
		const report = gapReport(inventory);
		for (const { invariant } of gaps) expect(report).toContain(`\n| \`${invariant}\` |`);
	});

	it('rest on assessments that say what is missing and cite tests that exist', () => {
		for (const [invariant, { risk, missing, needed, test }] of Object.entries(assessments)) {
			expect(GAP_RISKS, invariant).toContain(risk);
			if (missing !== undefined) expect(GAP_CAUSES, invariant).toContain(missing);
			expect(missing === undefined, `${invariant}: a stated cause names the evidence needed`).toBe(
				needed === undefined,
			);
			expect(missing === 'citation', `${invariant}: a citation names its test`).toBe(test !== undefined);
			if (test) expect(existsSync(join(ROOT, test)), `${invariant}: ${test}`).toBe(true);
		}
	});
});

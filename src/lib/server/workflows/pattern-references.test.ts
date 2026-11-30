/**
 * Negative controls for the workflow-page declarations (POE Slice 7): each broken declaration is
 * reported by name, page and rule; nothing is dropped or repaired.
 */
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '#lib/server/patterns/index.ts';
import { type WorkflowCard, workflows } from '#lib/workflows/catalog.ts';
import { WORKFLOW_PATTERNS, type WorkflowPatterns, workflowReferenceProblems } from './pattern-references';

const card = workflows[0];
const empty: WorkflowPatterns = { builds_on: [], composes: [], references: [] };
const problems = (declared: WorkflowPatterns, cards: readonly WorkflowCard[] = [card]) =>
	workflowReferenceProblems(REGISTRY, cards, { [card.slug]: declared }).join('\n');
const pattern = REGISTRY.patterns.find((record) => record.kind === 'pattern')?.id as string;
const principle = REGISTRY.patterns.find((record) => record.kind === 'principle')?.id as string;

describe('workflow page declarations', () => {
	it('the committed declarations hold, and cover every page', () => {
		expect(workflowReferenceProblems(REGISTRY)).toEqual([]);
		expect(Object.keys(WORKFLOW_PATTERNS).sort()).toEqual(workflows.map((w) => w.slug).sort());
	});

	it('the fixtures exist (otherwise these controls would be vacuous)', () => {
		expect(card && pattern && principle).toBeTruthy();
		expect(problems(empty)).toBe('');
	});

	it('an unknown record is reported with the page and a fix', () => {
		expect(problems({ ...empty, references: [{ id: 'no-such-record', why: 'x' }] })).toMatch(
			/'no-such-record' is not a registry record — fix the id or remove it/,
		);
	});

	it('a principle is never a relationship target', () => {
		expect(problems({ ...empty, builds_on: [{ id: principle, why: 'x' }] })).toContain('is a principle');
	});

	it('one record, one relationship per page', () => {
		const twice = { ...empty, builds_on: [{ id: pattern, why: 'a' }], references: [{ id: pattern, why: 'b' }] };
		expect(problems(twice)).toContain('declared more than once');
	});

	it('a missing why is reported', () => {
		expect(problems({ ...empty, references: [{ id: pattern, why: ' ' }] })).toContain('has no why');
	});

	it('the constituent rule: required takes no when, optional and conditional need one', () => {
		expect(problems({ ...empty, composes: [{ id: pattern, level: 'required', when: 'x', why: 'y' }] })).toContain(
			'takes no when',
		);
		expect(problems({ ...empty, composes: [{ id: pattern, level: 'optional', why: 'y' }] })).toContain(
			'needs the when',
		);
		expect(
			problems({ ...empty, composes: [{ id: pattern, level: 'sometimes' as 'optional', when: 'x', why: 'y' }] }),
		).toContain('is not one of');
	});

	it('a page without a declaration, or a declaration without a page', () => {
		expect(workflowReferenceProblems(REGISTRY, [card], {}).join()).toContain('no declaration');
		expect(workflowReferenceProblems(REGISTRY, [], { 'gone-page': empty }).join()).toContain('is not a workflow page');
	});
});

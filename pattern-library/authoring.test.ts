/**
 * The authoring lifecycle as executable examples (the procedure is
 * `pattern-library/README.md` "Authoring"). Each operation runs on an ISOLATED clone of the
 * committed registry, never on a production record: done right it is accepted and the graph shows
 * its consequence; done wrong it is refused with a diagnostic that names the record and the rule.
 * Nothing is repaired: a refused change stays refused until the author changes it.
 */
import { describe, expect, it } from 'vitest';
import { withVerification } from './evidence/attach.ts';
import { buildProjection } from './evidence/projection.ts';
import { patternGraph } from './pattern-graph.ts';
import registryJson from './registry.json';
import { type PatternRecord, parseRegistry, type Registry } from './schema.ts';

const COMMITTED = registryJson as unknown as Registry;
const why = 'an authoring example';

/** A clone with `change` applied, parsed as the loaders would: the registry, or the refusal. */
function edit(change: (patterns: PatternRecord[]) => void): { registry: Registry | null; errors: string } {
	const clone = structuredClone(COMMITTED);
	change(clone.patterns);
	const { registry, errors } = parseRegistry(clone);
	return { registry, errors: errors.join('\n') };
}
const byId = (patterns: PatternRecord[], id: string) => patterns.find((record) => record.id === id) as PatternRecord;

/** A new light record copied from a plain one: a fresh concept, nothing relates to it yet. */
function newRecord(id: string, extra: Partial<PatternRecord> = {}): PatternRecord {
	const template = structuredClone(byId(COMMITTED.patterns, 'middleware-hook-chain'));
	return { ...template, id, title: `Example ${id}`, evidence: [], invariants: [], ...extra };
}

describe('authoring, done right and done wrong', () => {
	it('the template and targets exist (otherwise every example below is vacuous)', () => {
		for (const id of ['middleware-hook-chain', 'hosted-mcp', 'multi-client-core'])
			expect(byId(COMMITTED.patterns, id), id).toBeDefined();
	});

	it('add a record: accepted; a duplicate id is refused', () => {
		expect(edit((patterns) => patterns.push(newRecord('example-cache-warmup'))).errors).toBe('');
		expect(edit((patterns) => patterns.push(newRecord('hosted-mcp'))).errors).toContain(
			"duplicate pattern id 'hosted-mcp'",
		);
	});

	it('add a deep record: it carries its own short title (no second map to edit); none is refused', () => {
		const deep = (extra: Partial<PatternRecord>) => {
			const template = structuredClone(byId(COMMITTED.patterns, 'multi-client-core'));
			const invariants = template.invariants?.map((invariant) => ({ ...invariant, combined: undefined }));
			return { ...template, id: 'example-deep-card', title: 'Example deep card', evidence: [], invariants, ...extra };
		};
		expect(edit((patterns) => patterns.push(deep({ short_title: 'Example' }))).errors).toBe('');
		expect(edit((patterns) => patterns.push(deep({ short_title: undefined }))).errors).toContain(
			'(example-deep-card).short_title',
		);
		expect(edit((patterns) => patterns.push(newRecord('example-light-row', { short_title: 'Row' }))).errors).toContain(
			'(example-light-row).short_title',
		);
	});

	it('add a prerequisite: the plan builds the foundation first; a typo gets a suggestion, not a fix', () => {
		const added = edit((patterns) =>
			patterns.push(newRecord('example-agent-gateway', { builds_on: [{ id: 'hosted-mcp', why }] })),
		);
		expect(added.errors).toBe('');
		const order = patternGraph(added.registry as Registry).adopt(['example-agent-gateway']).steps;
		expect(order.indexOf('hosted-mcp')).toBeLessThan(order.indexOf('example-agent-gateway'));
		const typo = edit((patterns) =>
			patterns.push(newRecord('example-agent-gateway', { builds_on: [{ id: 'hosted-mpc', why }] })),
		);
		expect(typo.errors).toContain("did you mean 'hosted-mcp'");
	});

	it('add a composition: an optional part states its when; without it, refused by name', () => {
		const part = { id: 'hosted-mcp', level: 'optional' as const, why };
		expect(
			edit((patterns) => patterns.push(newRecord('example-suite', { composes: [{ ...part, when: 'agents connect' }] })))
				.errors,
		).toBe('');
		expect(edit((patterns) => patterns.push(newRecord('example-suite', { composes: [part] }))).errors).toContain(
			'(example-suite)',
		);
	});

	it('add a specialization: invariants are inherited, so the old projection no longer fits', () => {
		const specialized = edit((patterns) =>
			patterns.push(newRecord('example-strict-core', { specializes: { id: 'multi-client-core', why } })),
		);
		expect(specialized.errors).toBe('');
		const registry = specialized.registry as Registry;
		const inherited = patternGraph(registry).inheritedInvariants('example-strict-core');
		expect(inherited.flatMap((entry) => entry.invariants).length).toBeGreaterThan(0);
		// Projections to refresh: the committed projection was derived from the committed registry.
		const stale = buildProjection(
			COMMITTED,
			{ format: 2, note: '', observations: [] },
			() => ({ identity: 'x', missing: [] }),
			() => [],
		);
		expect(withVerification(registry, stale).verificationRefused?.join()).toContain('patterns:evidence --derive');
	});

	it('add a reference: context may cycle; a foundation cycle is refused', () => {
		const references = edit((patterns) => {
			byId(patterns, 'hosted-mcp').references.push({ id: 'middleware-hook-chain', why });
			byId(patterns, 'middleware-hook-chain').references.push({ id: 'hosted-mcp', why });
		});
		expect(references.errors).toBe('');
		const cycle = edit((patterns) => {
			patterns.push(newRecord('example-a', { builds_on: [{ id: 'example-b', why }] }));
			patterns.push(newRecord('example-b', { builds_on: [{ id: 'example-a', why }] }));
		});
		expect(cycle.errors).toContain('adoption relationships form a cycle');
	});

	it('retire or rename: a record others still relate to cannot just disappear', () => {
		const target = COMMITTED.patterns.find((record) =>
			COMMITTED.patterns.some((other) => other.builds_on.some((ref) => ref.id === record.id)),
		) as PatternRecord;
		const retired = edit((patterns) => patterns.splice(patterns.indexOf(byId(patterns, target.id)), 1));
		expect(retired.registry).toBeNull();
		expect(retired.errors).toContain(`'${target.id}' does not exist`);
	});

	it('a principle is applied through an assumption, never adopted as a step', () => {
		const principle = COMMITTED.patterns.find((record) => record.kind === 'principle') as PatternRecord;
		const wrong = edit((patterns) =>
			patterns.push(newRecord('example-ui', { builds_on: [{ id: principle.id, why }] })),
		);
		expect(wrong.errors).toContain('a principle — principles apply through a scoped assumption');
	});
});

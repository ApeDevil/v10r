import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../src/lib/server/patterns/registry.ts';
import { EXPLORER_PERSPECTIVES } from './explorer-perspectives.ts';
import {
	EXPLORE_PATTERNS_TOOL,
	type ExploredFocus,
	explorePatterns,
	type PatternExploration,
} from './pattern-explorer.ts';
import { patternGraph } from './pattern-graph.ts';
import { assemble } from './planner.ts';
import { NEXT_ACTIONS_HEADING } from './query.ts';
import { adoptionTargets, maturityOf } from './schema.ts';

type FullFocus = Omit<Extract<PatternExploration, { kind: 'focus' }>, 'focus'> & {
	focus: ExploredFocus & { perspectives: Required<ExploredFocus['perspectives']> };
};

/** A focus with every perspective computed, as the human explorer's tabs together see it. */
function focus(id: string) {
	const outcome = explorePatterns(
		REGISTRY,
		{ id },
		{ siteOrigin: 'https://v10r.example', perspectives: EXPLORER_PERSPECTIVES },
	);
	if (!outcome.ok || outcome.exploration.kind !== 'focus') throw new Error(`no focus for ${id}`);
	return { text: outcome.text, exploration: outcome.exploration as FullFocus };
}

const byId = new Map(REGISTRY.patterns.map((pattern) => [pattern.id, pattern]));
const graph = patternGraph(REGISTRY);
/** What adopting a record makes a step without a decision: foundations and required constituents. */
const unconditional = (id: string) =>
	graph
		.effectiveEdges(id)
		.filter((edge) => edge.type === 'builds_on' || edge.level === 'required')
		.map((edge) => edge.to);
/** Every record whose adoption names `id` (builds on, composes at any level, specializes). */
const adopters = (id: string) =>
	REGISTRY.patterns.filter((pattern) => adoptionTargets(pattern).some((edge) => edge.id === id)).map((p) => p.id);
const MOST_ADOPTED = [...byId.keys()].sort((a, b) => adopters(b).length - adopters(a).length)[0];

describe('explore_patterns definition', () => {
	it('stays name/description/inputSchema only (B1)', () => {
		expect(Object.keys(EXPLORE_PATTERNS_TOOL).sort()).toEqual(['description', 'inputSchema', 'name']);
	});
});

describe('explorePatterns — focus', () => {
	const hub = [...byId.values()].find(
		(pattern) => pattern.tier === 'deep' && pattern.builds_on.length > 0 && pattern.composes.length > 0,
	);
	if (!hub) throw new Error('the registry has no deep pattern that builds on and composes others');

	it('lists what adopting it builds in adoption order, each after its own foundations and constituents', () => {
		const { exploration } = focus(hub.id);
		const order = exploration.focus.prerequisites.map((entry) => entry.id);
		for (const id of unconditional(hub.id)) expect(order).toContain(id);
		for (const [index, id] of order.entries()) {
			for (const dep of unconditional(id)) {
				if (order.includes(dep)) expect(order.indexOf(dep), `${dep} before ${id}`).toBeLessThan(index);
			}
		}
		for (const entry of exploration.focus.prerequisites) expect(entry.depth).toBeGreaterThanOrEqual(1);
		for (const entry of hub.builds_on) {
			expect(exploration.focus.prerequisites.find((step) => step.id === entry.id)?.relation).toBe('builds_on');
		}
	});

	it('keeps conditional and optional constituents open, never as steps', () => {
		const { exploration } = focus(hub.id);
		const steps = exploration.focus.prerequisites.map((entry) => entry.id);
		for (const entry of hub.composes.filter((constituent) => constituent.level !== 'required')) {
			expect(steps, entry.id).not.toContain(entry.id);
			expect(exploration.focus.open.map((open) => open.id)).toContain(entry.id);
		}
	});

	it('lists every pattern that builds on, contains or specializes the focus, directly or not', () => {
		const target = MOST_ADOPTED;
		const { exploration } = focus(target);
		const direct = adopters(target);
		expect(exploration.focus.dependents).toEqual(direct);
		for (const id of direct) expect(exploration.focus.allDependents).toContain(id);
		for (const id of exploration.focus.allDependents) {
			// each adopter reaches the target through adoption relationships
			const seen = new Set<string>();
			const queue = [id];
			let reaches = false;
			while (queue.length > 0) {
				const current = queue.pop() as string;
				if (seen.has(current)) continue;
				seen.add(current);
				const pattern = byId.get(current);
				const deps = pattern ? adoptionTargets(pattern).map((edge) => edge.id) : [];
				if (deps.includes(target)) reaches = true;
				queue.push(...deps);
			}
			expect(reaches, id).toBe(true);
		}
	});

	it('names every id it mentions in `patterns`, and nothing else', () => {
		const { exploration } = focus(hub.id);
		const named = new Set([
			exploration.focus.id,
			...exploration.focus.prerequisites.map((entry) => entry.id),
			...exploration.focus.allDependents,
			...exploration.focus.open.map((entry) => entry.id),
			...exploration.focus.references,
			...exploration.focus.referencedBy,
			...(exploration.focus.specializes ? [exploration.focus.specializes] : []),
			...exploration.focus.perspectives.composition.constituents.flatMap((node) => [node.id, ...node.sharedWith]),
			...exploration.focus.perspectives.composition.partOf.map((entry) => entry.id),
			...exploration.focus.perspectives.composition.generalizations,
			...exploration.focus.perspectives.composition.specializations,
			...exploration.focus.perspectives.dependencies.assumptions.map((entry) => entry.id),
			...exploration.focus.perspectives.adoption.steps.map((step) => step.id),
		]);
		expect(new Set(exploration.patterns.map((pattern) => pattern.id))).toEqual(named);
	});

	it('summarises invariants and links the docs page on the given origin', () => {
		const { exploration, text } = focus(hub.id);
		expect(exploration.focus.invariantCount).toBe(hub.invariants.length);
		expect(exploration.focus.invariants).toEqual(hub.invariants.slice(0, 3).map((invariant) => invariant.text));
		expect(exploration.focus.maturity).toBe(maturityOf(REGISTRY, hub.id));
		expect(exploration.focus.docsUrl).toBe(`https://v10r.example/docs/pattern-library/${hub.id}`);
		expect(text).toContain(exploration.focus.docsUrl);
		expect(text).toContain(NEXT_ACTIONS_HEADING);
	});

	it('the text fallback carries the same graph as the JSON', () => {
		const { exploration, text } = focus(MOST_ADOPTED);
		for (const id of exploration.focus.allDependents) expect(text).toContain(`\`${id}\``);
		for (const { id } of exploration.focus.prerequisites) expect(text).toContain(`\`${id}\``);
	});
});

describe('explorePatterns — overview and refusals', () => {
	it('without an id: every pattern in the graph, by category, with hubs', () => {
		const outcome = explorePatterns(REGISTRY, {});
		if (!outcome.ok || outcome.exploration.kind !== 'overview') throw new Error('no overview');
		const { exploration } = outcome;
		const inGraph = REGISTRY.patterns.filter(
			(pattern) => adoptionTargets(pattern).length > 0 || adopters(pattern.id).length > 0,
		);
		expect(exploration.patterns.map((pattern) => pattern.id).sort()).toEqual(inGraph.map((p) => p.id).sort());
		expect(exploration.categories.flatMap((category) => category.patterns).sort()).toEqual(
			inGraph.map((p) => p.id).sort(),
		);
		expect(exploration.unconnected).toBe(REGISTRY.patterns.length - inGraph.length);
		expect(exploration.hubs[0].id).toBe(MOST_ADOPTED);
		// A reference is navigation, not adoption: a record related only by references stands alone.
		const referenceOnly = REGISTRY.patterns.filter(
			(pattern) =>
				pattern.references.length > 0 && adoptionTargets(pattern).length === 0 && adopters(pattern.id).length === 0,
		);
		for (const pattern of referenceOnly)
			expect(exploration.patterns.map((entry) => entry.id)).not.toContain(pattern.id);
	});

	it('refuses a malformed id and names a recovery', () => {
		for (const id of [42, '', 'x'.repeat(513)]) {
			const outcome = explorePatterns(REGISTRY, { id });
			expect(outcome.ok).toBe(false);
			if (!outcome.ok) {
				expect(outcome.diag).toBe('invalid_args');
				expect(outcome.next.length).toBeGreaterThan(0);
			}
		}
	});

	it('reports an unknown id as not_found, a registry gap', () => {
		const outcome = explorePatterns(REGISTRY, { id: 'no-such-pattern' });
		expect(outcome).toMatchObject({ ok: false, diag: 'not_found' });
	});
});

describe('explorePatterns — perspectives (one graph, one projection, one planner)', () => {
	const ids = REGISTRY.patterns.map((pattern) => pattern.id);

	it('composition lists every record once, however many wholes share it', () => {
		for (const id of ids) {
			const nodes = focus(id).exploration.focus.perspectives.composition.constituents.map((node) => node.id);
			expect(new Set(nodes).size, id).toBe(nodes.length);
			expect(nodes, id).not.toContain(id);
		}
	});

	it('composition inverses are the graph inverses', () => {
		for (const id of ids) {
			const { composition } = focus(id).exploration.focus.perspectives;
			// Effective, not authored: a specialization is part of what its generalization composes.
			expect(composition.partOf.map((entry) => entry.id).sort(), id).toEqual(
				graph
					.effectiveEdgesTo(id, 'composes')
					.map((edge) => edge.from)
					.sort(),
			);
			expect(composition.specializations.sort(), id).toEqual(
				REGISTRY.patterns
					.filter((pattern) => pattern.specializes?.id === id)
					.map((pattern) => pattern.id)
					.sort(),
			);
		}
	});

	it('dependencies keep prerequisites apart from references', () => {
		for (const id of ids) {
			const { dependencies } = focus(id).exploration.focus.perspectives;
			const record = byId.get(id);
			// Own foundations first, then inherited ones (each named by its generalization).
			const own = dependencies.foundations.filter((entry) => !entry.inheritedFrom).map((entry) => entry.id);
			expect(own, id).toEqual(record?.builds_on.map((entry) => entry.id));
			expect(dependencies.references, id).toEqual(record?.references.map((entry) => entry.id));
			expect(
				dependencies.foundations.filter((entry) => dependencies.references.includes(entry.id)),
				id,
			).toEqual([]);
		}
	});

	it('evidence is the projection, never a second derivation', () => {
		for (const id of ids) {
			const { evidence } = focus(id).exploration.focus.perspectives;
			const verification = REGISTRY.verification?.records[id];
			expect(evidence.maturity, id).toBe(verification?.maturity);
			expect(
				evidence.invariants.map((entry) => [entry.id, entry.status]),
				id,
			).toEqual(verification?.invariants.map((entry) => [entry.invariant, entry.status]));
			expect(evidence.checks.map((check) => check.ref)).toEqual(verification?.evidence.map((entry) => entry.evidence));
		}
	});

	it('a check shows the derivation decision as is: a gap is never a failure, a demonstration never verification', () => {
		for (const id of ids) {
			const { evidence } = focus(id).exploration.focus.perspectives;
			const decisions = REGISTRY.verification?.records[id]?.evidence ?? [];
			for (const check of evidence.checks) {
				const decided = decisions.find((entry) => entry.evidence === check.ref);
				expect(check.decision, check.ref).toBe(decided?.decision);
				if (check.label.startsWith('FAILED'))
					expect(check.decision, check.ref).toMatch(/^(failed|incomplete|expected-failure)$/);
				if (check.decision === 'not-run' || check.decision === 'unavailable') expect(check.label).not.toMatch(/fail/i);
				if (check.kind === 'showcase') {
					expect(check.decision, check.ref).toMatch(/^(demonstrates|unverified-showcase)$/);
					expect(check.verifies, check.ref).toEqual([]);
					expect(check.label, check.ref).not.toMatch(/^verifies/);
				}
			}
		}
	});

	it("adoption is the planner's plan: the same steps recommend_emulation_plan assembles by id", () => {
		for (const id of ids.slice(0, 40)) {
			const { adoption } = focus(id).exploration.focus.perspectives;
			const plan = assemble(REGISTRY, {
				roots: new Map([[id, ['id']]]),
				conditions: new Map(),
				selected: new Set(),
				excluded: new Set(),
				target: { provides: null, lacks: new Set(), existing: new Set() },
			});
			expect(
				adoption.steps.map((step) => step.id),
				id,
			).toEqual(plan.steps.map((step) => step.id));
		}
	});

	it('a settled condition changes the adoption plan the planner way', () => {
		const withCondition = ids.find((id) => focus(id).exploration.focus.perspectives.adoption.conditions.length > 0);
		if (!withCondition) return;
		const condition = focus(withCondition).exploration.focus.perspectives.adoption.conditions[0];
		const outcome = explorePatterns(
			REGISTRY,
			{ id: withCondition, view: 'adoption' },
			{ conditions: new Map([[condition.id, 'satisfied']]) },
		);
		if (!outcome.ok || outcome.exploration.kind !== 'focus') throw new Error('no focus');
		const settled = outcome.exploration.focus.perspectives.adoption?.conditions.find(
			(entry) => entry.id === condition.id,
		);
		expect(settled?.state).toBe('satisfied');
	});

	it('taxonomy is navigation: group and category from the registry, siblings by category', () => {
		for (const id of ids.slice(0, 40)) {
			const { taxonomy } = focus(id).exploration.focus.perspectives;
			const record = byId.get(id);
			expect(taxonomy.category.id).toBe(record?.category);
			expect(taxonomy.siblings.every((sibling) => byId.get(sibling)?.category === record?.category)).toBe(true);
		}
	});

	it('the overview catalog lists every record once, in registry order, only when asked for', () => {
		const outcome = explorePatterns(REGISTRY, {}, { catalog: true });
		if (!outcome.ok || outcome.exploration.kind !== 'overview') throw new Error('no overview');
		expect(outcome.exploration.catalog?.map((entry) => entry.id)).toEqual(ids);
		const plain = explorePatterns(REGISTRY, {});
		if (!plain.ok || plain.exploration.kind !== 'overview') throw new Error('no overview');
		expect(plain.exploration.catalog).toBeUndefined();
	});

	it('a plain answer carries no perspective; `view` adds exactly the one asked for', () => {
		const plain = explorePatterns(REGISTRY, { id: 'layered-rag' });
		if (!plain.ok || plain.exploration.kind !== 'focus') throw new Error('no focus');
		expect(plain.exploration.focus.perspectives).toEqual({});
		for (const view of EXPLORER_PERSPECTIVES) {
			const one = explorePatterns(REGISTRY, { id: 'layered-rag', view });
			if (!one.ok || one.exploration.kind !== 'focus') throw new Error('no focus');
			expect(Object.keys(one.exploration.focus.perspectives)).toEqual([view]);
			// The same perspective, whichever way it was asked for.
			expect(one.exploration.focus.perspectives[view]).toEqual(
				focus('layered-rag').exploration.focus.perspectives[view],
			);
		}
	});

	it('rejects an unknown view', () => {
		const outcome = explorePatterns(REGISTRY, { id: 'layered-rag', view: 'everything' });
		expect(outcome.ok).toBe(false);
		if (!outcome.ok) expect(outcome.diag).toBe('invalid_args');
	});
});

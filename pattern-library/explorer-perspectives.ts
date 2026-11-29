/**
 * The five perspectives of the Pattern Explorer (POE Slice 6): taxonomy, composition, dependencies,
 * evidence and adoption. Each is a projection of the same three things every agent surface reads —
 * the canonical registry, its typed relationship graph (`pattern-graph.ts`) and the generated
 * verification projection (`verificationOf`) — and adoption is the planner's own plan
 * (`planner.ts` `assemble`, the function behind `recommend_emulation_plan`). Nothing here keeps a
 * second ontology, walks the graph by hand beside `PatternGraph`, or plans on its own.
 *
 * One computation serves the human explorer (`/docs/pattern-library/explorer`) and the MCP App
 * explorer (`explore_patterns`' View), so the two cannot disagree about a record.
 *
 * Framework-free and filesystem-free.
 */
import type { HealthState, InvariantStatus } from './evidence/derive-maturity.ts';
import { globalEvidenceId, type PatternEvidenceKind } from './evidence/evidence-model.ts';
import { PROVEN_MEANING } from './evidence/evidence-text.ts';
import type { EvidenceState } from './explorer-vocabulary.ts';
import { NEED_LEVEL_LABELS, needLabel } from './infrastructure-needs.ts';
import type { PatternGraph } from './pattern-graph.ts';
import { assemble, type NeedStatus, stepReasonText } from './planner.ts';
import { type EntityKind, maturityOf, type PatternRecord, type Registry, verificationOf } from './schema.ts';

export {
	EVIDENCE_STATES,
	type EvidenceState,
	EXPLORER_PERSPECTIVES,
	type ExplorerPerspective,
	PERSPECTIVE_TEXT,
} from './explorer-vocabulary.ts';

// ─── Taxonomy ─────────────────────────────────────────────────────────────────────────────────

export interface TaxonomyPerspective {
	kind: EntityKind;
	group: { id: string; title: string };
	category: { id: string; title: string };
	capabilities: string[];
	/** Other records filed in the same category (navigation, not a relationship). */
	siblings: string[];
}

export function taxonomyOf(registry: Registry, record: PatternRecord): TaxonomyPerspective {
	const category = registry.categories.find((entry) => entry.id === record.category);
	const group = registry.groups.find((entry) => entry.id === category?.group);
	return {
		kind: record.kind,
		group: { id: group?.id ?? '', title: group?.title ?? '' },
		category: { id: record.category, title: category?.title ?? record.category },
		capabilities: record.capabilities,
		siblings: registry.patterns
			.filter((entry) => entry.category === record.category && entry.id !== record.id)
			.map((entry) => entry.id),
	};
}

// ─── Composition ──────────────────────────────────────────────────────────────────────────────

export interface CompositionNode {
	id: string;
	/** Each record appears once; every whole that composes it is listed here, nearest first. */
	partOf: { id: string; level: string; when?: string }[];
	/** Composition hops from the focus. */
	depth: number;
	/** Also a constituent of records outside this tree. */
	sharedWith: string[];
}

export interface CompositionPerspective {
	/** The constituent tree below the focus, flattened: one node per record, never duplicated. */
	constituents: CompositionNode[];
	/** Wholes that compose the focus (derived inverse of `composes`). */
	partOf: { id: string; level: string; when?: string }[];
	/** Its generalization chain, nearest first. */
	generalizations: string[];
	/** Records that specialize it (derived inverse of `specializes`). */
	specializations: string[];
}

export function compositionOf(graph: PatternGraph, record: PatternRecord): CompositionPerspective {
	const nodes = new Map<string, CompositionNode>();
	const queue: { id: string; depth: number }[] = [{ id: record.id, depth: 0 }];
	while (queue.length > 0) {
		const current = queue.shift() as { id: string; depth: number };
		for (const edge of graph.edgesFrom(current.id, 'composes')) {
			if (edge.to === record.id) continue;
			const via = { id: current.id, level: edge.level ?? 'required', ...(edge.when ? { when: edge.when } : {}) };
			const known = nodes.get(edge.to);
			if (known) {
				if (!known.partOf.some((entry) => entry.id === via.id)) known.partOf.push(via);
				continue;
			}
			nodes.set(edge.to, { id: edge.to, partOf: [via], depth: current.depth + 1, sharedWith: [] });
			queue.push({ id: edge.to, depth: current.depth + 1 });
		}
	}
	const inTree = new Set([record.id, ...nodes.keys()]);
	for (const node of nodes.values()) {
		node.sharedWith = graph
			.edgesTo(node.id, 'composes')
			.map((edge) => edge.from)
			.filter((from) => !inTree.has(from));
	}
	return {
		constituents: [...nodes.values()],
		partOf: graph
			.edgesTo(record.id, 'composes')
			.map((edge) => ({ id: edge.from, level: edge.level ?? 'required', ...(edge.when ? { when: edge.when } : {}) })),
		generalizations: graph.generalizations(record.id),
		specializations: graph.edgesTo(record.id, 'specializes').map((edge) => edge.from),
	};
}

// ─── Dependencies ─────────────────────────────────────────────────────────────────────────────

export interface DependencyPerspective {
	/** Its direct foundations (`builds_on`); the transitive prerequisites are the focus's `prerequisites`. */
	foundations: string[];
	/** Infrastructure by level, with pins and conditions as every surface prints them. */
	needs: { need: string; level: string; label: string; conditions: string[]; pins: string[] }[];
	/** Assumptions about the target (platform conventions and principles) that scope it. */
	assumptions: { id: string; why: string }[];
	/** Existing approaches a target may already have instead (from the record's alternatives). */
	equivalents: { approach: string; preferWhen: string }[];
	/** References: context only, never a step and never a prerequisite. */
	references: string[];
	referencedBy: string[];
}

export function dependenciesOf(graph: PatternGraph, record: PatternRecord): DependencyPerspective {
	return {
		foundations: record.builds_on.map((entry) => entry.id),
		needs: graph.needs(record.id).map((need) => ({
			need: need.need,
			level: NEED_LEVEL_LABELS[need.level],
			label: needLabel(need, { condition: true }),
			conditions: need.conditions,
			pins: need.pins.map((pin) => pin.technology),
		})),
		assumptions: graph.assumptionsFor(record.id).map((assumption) => ({ id: assumption.id, why: assumption.why })),
		equivalents: (record.alternatives ?? []).map((entry) => ({
			approach: entry.approach,
			preferWhen: entry.prefer_when,
		})),
		references: record.references.map((entry) => entry.id),
		referencedBy: graph.edgesTo(record.id, 'references').map((edge) => edge.from),
	};
}

// ─── Evidence ─────────────────────────────────────────────────────────────────────────────────

/** What a check's current state means, in one vocabulary (never a quality score). */

export interface EvidenceCheck {
	ref: string;
	kind: PatternEvidenceKind;
	/** A repository file, or a route / URL for a showcase or live check (inspectable). */
	path: string;
	tests: string[];
	environments: string[];
	covers: { invariant: string; partial?: string }[];
	claims: string[];
	/** The ledger result as the projection carries it (`none` = no recorded execution). */
	result: string;
	applicable: boolean;
	/** The health finding, when the check needs attention. */
	health: { state: HealthState; detail: string } | null;
	state: EvidenceState;
}

export interface EvidencePerspective {
	maturity: string;
	/** Why this maturity and not the next one up. */
	reason: string;
	provenMeaning: string;
	/** Health is reported beside maturity, never folded into it. */
	health: string;
	invariants: {
		id: string;
		text: string;
		inherited: boolean;
		status: InvariantStatus | 'unassessed';
		by: string[];
		gap?: string;
	}[];
	checks: EvidenceCheck[];
	/** An evidence gap (nothing applicable) is not a failing implementation; both are counted apart. */
	counts: { failing: number; gaps: number; executed: number; showcasesUnverified: number };
}

function checkState(health: EvidenceCheck['health'], applicable: boolean, partial: boolean): EvidenceState {
	if (health) {
		if (health.state === 'failed' || health.state === 'incomplete' || health.state === 'expected-failure')
			return 'failing';
		if (health.state === 'stale') return 'stale';
		if (health.state === 'unavailable') return 'unavailable';
		if (health.state === 'not-run' || health.state === 'skipped') return 'not-executed';
		return 'unverified';
	}
	if (!applicable) return 'unverified';
	return partial ? 'partial' : 'verified';
}

export function evidenceOf(registry: Registry, graph: PatternGraph, record: PatternRecord): EvidencePerspective {
	const verification = verificationOf(registry, record.id);
	const texts = new Map<string, string>([
		...record.invariants.map((invariant) => [`${record.id}#${invariant.key}`, invariant.text] as const),
		...graph
			.inheritedInvariants(record.id)
			.flatMap(({ from, invariants }) =>
				invariants.map((invariant) => [`${from}#${invariant.key}`, invariant.text] as const),
			),
	]);
	const checks: EvidenceCheck[] = record.evidence.map((entry) => {
		const ref = globalEvidenceId(record.id, entry.id);
		const current = verification?.evidence.find((item) => item.id === ref);
		const finding = verification?.health.find((item) => item.evidence === ref);
		const health = finding ? { state: finding.state, detail: finding.detail } : null;
		const applicable = current?.applicable ?? false;
		return {
			ref,
			kind: entry.kind,
			path: entry.path,
			tests: entry.tests ?? [],
			environments: entry.environments,
			covers: entry.covers.map((c) => ({ invariant: c.invariant, ...(c.partial ? { partial: c.partial } : {}) })),
			claims: (entry.claims ?? []).map((claim) => `${claim.scope}: ${claim.claim}`),
			result: current?.result ?? 'none',
			applicable,
			health,
			state: checkState(
				health,
				applicable,
				entry.covers.length === 0 || entry.covers.some((c) => c.partial !== undefined),
			),
		};
	});
	const invariants = verification
		? verification.invariants.map((entry) => ({
				id: entry.invariant,
				text: texts.get(entry.invariant) ?? entry.invariant,
				inherited: entry.inherited,
				status: entry.status,
				by: entry.by,
				...(entry.gap ? { gap: entry.gap } : {}),
			}))
		: [...texts].map(([id, text]) => ({
				id,
				text,
				inherited: !id.startsWith(`${record.id}#`),
				status: 'unassessed' as const,
				by: [],
			}));
	const health = verification?.health ?? [];
	return {
		maturity: maturityOf(registry, record.id),
		reason: verification?.reason ?? (registry.verificationRefused ? 'projection refused' : 'no projection attached'),
		provenMeaning: PROVEN_MEANING,
		health:
			health.length === 0
				? verification
					? 'healthy'
					: 'unassessed'
				: [...new Set(health.map((f) => f.state))]
						.map((state) => `${health.filter((f) => f.state === state).length} ${state}`)
						.join(' · '),
		invariants,
		checks,
		counts: {
			failing: invariants.filter((entry) => entry.status === 'failing').length,
			gaps: invariants.filter((entry) => entry.status === 'unverified' || entry.status === 'partial').length,
			executed: checks.filter((check) => check.result !== 'none').length,
			showcasesUnverified: health.filter((f) => f.state === 'unverified-showcase').length,
		},
	};
}

// ─── Adoption ─────────────────────────────────────────────────────────────────────────────────

export interface AdoptionPerspective {
	steps: { id: string; action: string; why: string; blocked: boolean }[];
	needs: { label: string; status: NeedStatus | null }[];
	/** Conditions the plan meets that nobody settled: each changes the plan when decided. */
	conditions: { id: string; when: string; state: 'satisfied' | 'unsatisfied' | 'unknown' }[];
	/** Conditional and optional constituents left open (never adopted silently). */
	open: string[];
	principles: string[];
	conventions: string[];
}

/**
 * The planner's plan for adopting this one record, as `recommend_emulation_plan {ids: [id]}` would
 * assemble it, with the caller's settled conditions. Principles are applied, never adopted.
 */
export function adoptionOf(
	registry: Registry,
	record: PatternRecord,
	conditions: ReadonlyMap<string, 'satisfied' | 'unsatisfied'> = new Map(),
): AdoptionPerspective {
	const plan = assemble(registry, {
		roots: new Map([[record.id, ['id']]]),
		conditions,
		selected: new Set(),
		excluded: new Set(),
		target: { provides: null, lacks: new Set(), existing: new Set() },
	});
	const settled = [...conditions].map(([id, state]) => ({
		id,
		when: plan.adoption.open.flatMap((o) => o.proposedBy).find((p) => p.condition.id === id)?.condition.when ?? id,
		state,
	}));
	return {
		steps: plan.steps.map((step) => ({
			id: step.id,
			action: step.action,
			why: stepReasonText(step),
			blocked: step.blockedBy.length > 0,
		})),
		needs: plan.needs.map((entry) => ({ label: needLabel(entry.need, { condition: true }), status: entry.status })),
		conditions: [
			...plan.unresolved.map((condition) => ({ id: condition.id, when: condition.when, state: 'unknown' as const })),
			...settled.filter((entry) => !plan.unresolved.some((condition) => condition.id === entry.id)),
		],
		open: plan.adoption.open.map((entry) => entry.id),
		principles: plan.principles.map((entry) => entry.id),
		conventions: plan.conventions.map((entry) => entry.id),
	};
}

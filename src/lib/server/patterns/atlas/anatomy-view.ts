/**
 * Anatomy: one record opened (`/ontology/<id>`), the Atlas's fifth perspective and the Explorer's
 * home. What the record is made of is nested inside it; what it stands on lies beneath it; what
 * rests on it is above; what it is a kind of and what it only references are beside it.
 *
 * A thin arrangement of what the Explorer already computes for a focus (`explore_patterns` with its
 * composition, dependencies and evidence perspectives): no relationship is followed here. A record
 * that is part of the whole by more than one path keeps ONE identity: it is nested once, at its
 * nearest whole, and every further path to it is a pointer to that one place.
 */

import { anatomyReaderState, type Narrowable } from '#lib/ontology/anatomy-reader-state.ts';
import type { StagePerspective } from '#lib/ontology/atlas-layout.ts';
import { DERIVED_MATURITIES } from '#patterns/evidence/derive-maturity.ts';
import {
	type CompositionNode,
	EXPLORER_PERSPECTIVES,
	type RelationshipEntry,
} from '#patterns/explorer-perspectives.ts';
import {
	type ExploredFocus,
	type ExploredPattern,
	type ExploreOptions,
	explorePatterns,
} from '#patterns/pattern-explorer.ts';
import { graphOf } from '#patterns/pattern-graph.ts';
import { RELATIONSHIP_TYPES } from '#patterns/schema.ts';
import { type ExplorerView, explorerView } from '../explorer-view';
import { REGISTRY, type Registry } from '../registry';
import { type AtlasView, type AtlasViewOptions, atlasPerspectives } from './atlas-view';
import { type AnatomyLexicon, anatomyLexicon } from './lexicon-view';

export interface AnatomyPart {
	id: string;
	level: string;
	when?: string;
	/** Why the whole contains it, as authored on the relationship. */
	why: string;
	/** The generalization that authored the relationship, when the whole holds it by inheritance. */
	inheritedFrom?: string;
	/** Wholes outside this record that also contain it: a shared constituent. */
	sharedWith: string[];
	/** True for a further path to a record already nested elsewhere in this anatomy. */
	pointer: boolean;
	parts: AnatomyPart[];
}

/** What the anatomy says of any record it names. */
export interface AnatomyRecord {
	title: string;
	kind: string;
	tier: string;
	maturity: string;
}

export interface Anatomy {
	id: string;
	title: string;
	kind: string;
	tier: string;
	maturity: string;
	health: string;
	summary: string;
	docsUrl: string;
	filed: string;
	/** Every record the anatomy names, by id. */
	known: Record<string, AnatomyRecord>;
	/** The maturity ladder with the rung this record stands on, and why it is not a rung higher. */
	ladder: { rung: string; reached: boolean; current: boolean }[];
	ladderReason: string;
	/** What it is made of, nested; a shared constituent keeps one place. */
	parts: AnatomyPart[];
	/** Records nested in the anatomy (pointers not counted). */
	partCount: number;
	/** What adopting it builds beneath it, nearest first, by hops. */
	ground: { hops: number; records: { id: string; relation: 'builds_on' | 'composes' }[] }[];
	wholes: RelationshipEntry[];
	/** Its generalization chain, nearest first, and the records that specialize it. */
	generalizations: string[];
	specializations: string[];
	/** Every record whose adoption includes it. */
	restingOnIt: string[];
	references: string[];
	referencedBy: string[];
	/** Infrastructure it needs, own and inherited through what it stands on. */
	needs: { level: string; label: string }[];
	invariants: { id: string; text: string; status: string; label: string; inherited: boolean }[];
	checks: { total: number; executed: number; verifying: number; demonstrating: number };
	/** Implementation references the record declares. */
	code: { path: string; note?: string }[];
	docs: { path: string; note?: string }[];
	lexicon: AnatomyLexicon;
}

/** One record opened: its anatomy, how the Explorer reads it, and the way back to the stage. */
export interface AnatomyPage {
	anatomy: Anatomy;
	/**
	 * The Explorer's readings of the record, all five, with any settled conditions: the page is a
	 * file, so it holds every reading and the browser opens the one the address asks for.
	 * `perspective` is null until the reader asks for one (`view`): the anatomy already shows the
	 * record's structure, so no reading opens by default and repeats it.
	 */
	reading: Pick<ExplorerView, 'perspectives' | 'conditions' | 'registryDigest'> & {
		perspective: ExplorerView['perspective'] | null;
		focus: ExploredFocus;
		known: Record<string, AnatomyRecord>;
	};
	/** The stage perspective to return to. */
	stage: StagePerspective;
	perspectives: AtlasView['perspectives'];
	/** The finder's state, carried so the way back loses nothing. */
	narrowing: { q: string; kind: string; maturity: string; group: string; rel: string[] };
	/** What the address may narrow to, for reading it again in the browser. */
	narrowable: Narrowable;
}

function nest(
	whole: string,
	nodes: readonly CompositionNode[],
	why: (from: string, to: string) => string,
): AnatomyPart[] {
	const partOf = (node: CompositionNode, parent: string): RelationshipEntry | undefined =>
		node.partOf.find((entry) => entry.id === parent);
	return nodes
		.filter((node) => partOf(node, whole))
		.map((node) => {
			const entry = partOf(node, whole) as RelationshipEntry;
			// `partOf` lists the nearest whole first: the record is nested there and pointed to elsewhere.
			const pointer = node.partOf[0].id !== whole;
			return {
				id: node.id,
				level: entry.level ?? 'required',
				...(entry.when ? { when: entry.when } : {}),
				why: why(whole, node.id),
				...(entry.inheritedFrom ? { inheritedFrom: entry.inheritedFrom } : {}),
				sharedWith: node.sharedWith,
				pointer,
				parts: pointer ? [] : nest(node.id, nodes, why),
			};
		});
}

const brief = (pattern: ExploredPattern): AnatomyRecord => ({
	title: pattern.title,
	kind: pattern.kind,
	tier: pattern.tier,
	maturity: pattern.maturity,
});

function anatomyOf(id: string, registry: Registry, appliedBy?: ExploreOptions['appliedBy']): Anatomy | null {
	const outcome = explorePatterns(
		registry,
		{ id },
		{ perspectives: ['taxonomy', 'composition', 'dependencies', 'evidence'], appliedBy },
	);
	if (!outcome.ok || outcome.exploration.kind !== 'focus') return null;
	const { focus, patterns } = outcome.exploration;
	const graph = graphOf(registry);
	const record = graph.byId.get(focus.id);
	const why = (from: string, to: string) =>
		graph.effectiveEdges(from).find((edge) => edge.type === 'composes' && edge.to === to)?.why ?? '';
	const { taxonomy, composition, dependencies, evidence } = focus.perspectives ?? {};
	// The dependencies perspective's context list (what the record references): display data, no walk.
	const { references: context = [] } = dependencies ?? {};
	const nodes = composition?.constituents ?? [];
	const rung = DERIVED_MATURITIES.indexOf(focus.maturity as (typeof DERIVED_MATURITIES)[number]);
	const hops = [...new Set(focus.prerequisites.map((step) => step.depth))].sort((a, b) => a - b);
	return {
		id: focus.id,
		title: focus.title,
		kind: focus.kind,
		tier: focus.tier,
		maturity: focus.maturity,
		health: focus.health,
		summary: focus.summary,
		docsUrl: focus.docsUrl,
		filed: taxonomy ? `${taxonomy.group.title} › ${taxonomy.category.title}` : focus.category,
		known: Object.fromEntries(patterns.map((pattern) => [pattern.id, brief(pattern)])),
		ladder: DERIVED_MATURITIES.map((name, index) => ({ rung: name, reached: index <= rung, current: index === rung })),
		ladderReason: evidence?.reason ?? '',
		parts: nest(focus.id, nodes, why),
		partCount: nodes.length,
		ground: hops.map((depth) => ({
			hops: depth,
			records: focus.prerequisites
				.filter((step) => step.depth === depth)
				.map((step) => ({ id: step.id, relation: step.relation })),
		})),
		wholes: composition?.partOf ?? [],
		generalizations: composition?.generalizations ?? [],
		specializations: composition?.specializations ?? [],
		restingOnIt: focus.allDependents,
		references: context,
		referencedBy: dependencies?.referencedBy ?? [],
		needs: (dependencies?.needs ?? []).map((need) => ({ level: need.level, label: need.label })),
		invariants: (evidence?.invariants ?? []).map((invariant) => ({
			id: invariant.id,
			text: invariant.text,
			status: invariant.status,
			label: invariant.label,
			inherited: invariant.inherited,
		})),
		checks: {
			total: evidence?.checks.length ?? 0,
			executed: evidence?.counts.executed ?? 0,
			verifying: evidence?.counts.verifying ?? 0,
			demonstrating: evidence?.counts.demonstrating ?? 0,
		},
		code: (record?.code ?? []).map((ref) => ({ path: ref.path, ...(ref.note ? { note: ref.note } : {}) })),
		docs: (record?.docs ?? []).map((ref) => ({ path: ref.path, ...(ref.note ? { note: ref.note } : {}) })),
		lexicon: anatomyLexicon(focus.id, registry) ?? { words: 0, shelves: [], remarks: [] },
	};
}

/** Null when no record has the id (ids are never aliased). */
export function anatomyPage(
	id: string,
	params: URLSearchParams,
	options: AtlasViewOptions = {},
	appliedBy?: ExploreOptions['appliedBy'],
	registry: Registry = REGISTRY,
): AnatomyPage | null {
	const anatomy = anatomyOf(id, registry, appliedBy);
	if (!anatomy) return null;
	const asked = new URLSearchParams(params);
	asked.set('id', id);
	const explorer = explorerView(asked, registry, appliedBy, EXPLORER_PERSPECTIVES);
	if (!explorer.focus) return null;
	const narrowable: Narrowable = {
		views: EXPLORER_PERSPECTIVES,
		kinds: explorer.options.kinds,
		maturities: explorer.options.maturities,
		groups: explorer.options.groups.map((group) => group.id),
		relationships: RELATIONSHIP_TYPES,
	};
	const reader = anatomyReaderState(params, options, narrowable);
	return {
		anatomy,
		reading: {
			perspective: reader.view as ExplorerView['perspective'] | null,
			perspectives: explorer.perspectives,
			conditions: explorer.conditions,
			registryDigest: explorer.registryDigest,
			focus: explorer.focus.focus,
			known: Object.fromEntries(explorer.focus.patterns.map((pattern) => [pattern.id, brief(pattern)])),
		},
		stage: reader.stage,
		perspectives: atlasPerspectives(),
		narrowing: reader.narrowing,
		narrowable,
	};
}

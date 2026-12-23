/**
 * The Ontology Atlas's view model (`/ontology`).
 *
 * One URL, one picture. `perspective` chooses how the ontology is drawn (an Atlas perspective); `id`
 * is the selected record; `q`, `kind`, `maturity` and `group` narrow it exactly as the Explorer's
 * finder does (they ARE the Explorer's finder: `explorerView`); repeated `rel` names the relationship
 * types drawn. Changing the perspective changes nothing else.
 *
 * Everything semantic is asked of the shared sources: the Atlas projection (`atlasOf`, over
 * `PatternGraph`), the Explorer's view model (`explorerView`) and its focus (`explore_patterns`).
 */

import { type ReaderDevice, returnStage } from '#lib/ontology/anatomy-reader-state.ts';
import {
	ATLAS_PERSPECTIVE_TEXT,
	ATLAS_PERSPECTIVES,
	type AtlasLayout,
	type AtlasPerspective,
	isStagePerspective,
	OPENING_PERSPECTIVE,
	type StagePerspective,
} from '#lib/ontology/atlas-layout.ts';
import { type AtlasProjection, type AtlasRelationship, atlasOf } from '#patterns/atlas-projection.ts';
import { graphOf } from '#patterns/pattern-graph.ts';
import { RELATIONSHIP_TYPES, type RelationshipType } from '#patterns/schema.ts';
import { type ExplorerFilters, type ExplorerView, explorerView } from '../explorer-view';
import { REGISTRY, type Registry } from '../registry';
import { atlasLayout } from './atlas-layouts';
import { finderLexicalNote } from './lexicon-view';

/** What the request says of the device, where the address does not choose a perspective. */
export type AtlasViewOptions = ReaderDevice;

export interface AtlasSelection {
	id: string;
	title: string;
	kind: string;
	tier: string;
	maturity: string;
	health: string;
	filed: string;
	summary: string;
	docsUrl: string;
	outgoing: AtlasRelationship[];
	incoming: AtlasRelationship[];
	/** Every record adopting it builds, transitively (the Explorer's prerequisites). */
	chain: string[];
}

export interface AtlasView {
	perspective: AtlasPerspective;
	/** Whether the URL named the perspective (a choice to remember) or a default applied. */
	chosen: boolean;
	perspectives: { id: AtlasPerspective; label: string; icon: string; question: string }[];
	/** The stage perspective to return to from Anatomy, and to draw the stage with. */
	stage: StagePerspective;
	atlas: AtlasProjection;
	/** Null on Anatomy: no stage is drawn. */
	layout: AtlasLayout | null;
	counts: { records: number; relationships: number; groups: number; categories: number; freeStanding: number };
	/** The relationship types drawn; all of them unless the URL narrows. */
	relationshipTypes: RelationshipType[];
	/** Ids left by the search and filters, in rank order; null when nothing narrows. */
	matches: string[] | null;
	/** How many records the search and filters leave. */
	matched: number;
	/** The Explorer's finder state and options: the same search and filters. */
	filters: Omit<ExplorerFilters, 'all'>;
	lexicalNote: string;
	options: ExplorerView['options'] & { relationshipTypes: RelationshipType[] };
	registryDigest: string;
	/** An `id` no record has. */
	notFound: string | null;
	projectionRefused: string[] | null;
	selected: AtlasSelection | null;
	/** Where a first look starts (`atlasLandmarks`): the stage draws them sharp and the rest muted or faint. */
	landmarks: string[];
}

/** How many landmarks a first look starts from: about what working memory holds, less one for the reader's question. */
const LANDMARK_COUNT = 3;

/**
 * The Atlas landmarks: the best-connected record of each of the best-connected groups, so a first
 * look lands on hubs that lead into different parts of the ontology. Derived, never hand-picked.
 */
export function atlasLandmarks(atlas: AtlasProjection, count = LANDMARK_COUNT): string[] {
	const degree = new Map<string, number>();
	for (const { from, to } of atlas.relationships) {
		degree.set(from, (degree.get(from) ?? 0) + 1);
		degree.set(to, (degree.get(to) ?? 0) + 1);
	}
	const ranked = atlas.records
		.filter((record) => (degree.get(record.id) ?? 0) > 0)
		.sort(
			(a, b) =>
				(degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || b.incoming - a.incoming || a.id.localeCompare(b.id),
		);
	const landmarks: string[] = [];
	const groups = new Set<string>();
	for (const record of ranked) {
		if (groups.has(record.group)) continue;
		groups.add(record.group);
		landmarks.push(record.id);
		if (landmarks.length === count) break;
	}
	return landmarks;
}

function perspectiveOf(params: URLSearchParams, options: AtlasViewOptions): { id: AtlasPerspective; chosen: boolean } {
	const asked = params.get('perspective');
	if (asked && (ATLAS_PERSPECTIVES as readonly string[]).includes(asked))
		return { id: asked as AtlasPerspective, chosen: true };
	if (options.remembered && isStagePerspective(options.remembered)) return { id: options.remembered, chosen: false };
	return { id: OPENING_PERSPECTIVE, chosen: false };
}

/** One projection per registry: the layouts are remembered against it (`atlasLayout`). */
const projections = new WeakMap<Registry, AtlasProjection>();
function projectionOf(registry: Registry): AtlasProjection {
	let atlas = projections.get(registry);
	if (!atlas) {
		atlas = atlasOf(graphOf(registry));
		projections.set(registry, atlas);
	}
	return atlas;
}

const landmarkSets = new WeakMap<AtlasProjection, string[]>();
function landmarksOf(atlas: AtlasProjection): string[] {
	let landmarks = landmarkSets.get(atlas);
	if (!landmarks) {
		landmarks = atlasLandmarks(atlas);
		landmarkSets.set(atlas, landmarks);
	}
	return landmarks;
}

export function atlasPerspectives(): AtlasView['perspectives'] {
	return ATLAS_PERSPECTIVES.map((id) => ({ id, ...ATLAS_PERSPECTIVE_TEXT[id] }));
}

/** The relationship types the URL asks to draw (`rel`): all of them unless it narrows. */
export function drawnTypes(params: URLSearchParams): { drawn: RelationshipType[]; narrowed: RelationshipType[] } {
	const asked = RELATIONSHIP_TYPES.filter((type) => params.getAll('rel').includes(type));
	const narrowed = asked.length > 0 && asked.length < RELATIONSHIP_TYPES.length ? asked : [];
	return { drawn: narrowed.length > 0 ? narrowed : [...RELATIONSHIP_TYPES], narrowed };
}

export function atlasView(
	params: URLSearchParams,
	options: AtlasViewOptions = {},
	registry: Registry = REGISTRY,
): AtlasView {
	const atlas = projectionOf(registry);
	const { id: perspective, chosen } = perspectiveOf(params, options);
	const stage: StagePerspective = isStagePerspective(perspective) ? perspective : returnStage(params, options);

	const everything = new URLSearchParams(params);
	everything.set('all', '1');
	const explorer = explorerView(everything, registry);
	const narrowed = Boolean(
		explorer.filters.q.trim() || explorer.filters.kind || explorer.filters.maturity || explorer.filters.group,
	);

	const relationshipTypes = drawnTypes(params).drawn;

	const focus = explorer.focus?.focus ?? null;
	const groupTitle = new Map(atlas.groups.map((group) => [group.id, group.title]));
	const categoryTitle = new Map(atlas.groups.flatMap((group) => group.categories.map((c) => [c.id, c.title] as const)));
	const record = focus ? atlas.records.find((entry) => entry.id === focus.id) : undefined;
	const selected: AtlasSelection | null =
		focus && record
			? {
					id: focus.id,
					title: focus.title,
					kind: focus.kind,
					tier: focus.tier,
					maturity: focus.maturity,
					health: focus.health,
					filed: `${groupTitle.get(record.group) ?? record.group} › ${categoryTitle.get(record.category) ?? record.category}`,
					summary: focus.summary,
					docsUrl: focus.docsUrl,
					outgoing: atlas.relationships.filter((relationship) => relationship.from === focus.id),
					incoming: atlas.relationships.filter((relationship) => relationship.to === focus.id),
					chain: focus.prerequisites.map((step) => step.id),
				}
			: null;

	return {
		perspective,
		chosen,
		perspectives: atlasPerspectives(),
		stage,
		atlas,
		layout: isStagePerspective(perspective) ? atlasLayout(atlas, perspective) : null,
		counts: {
			records: atlas.records.length,
			relationships: atlas.relationships.length,
			groups: atlas.groups.length,
			categories: atlas.groups.reduce((sum, group) => sum + group.categories.length, 0),
			freeStanding: atlas.records.filter((entry) => entry.freeStanding).length,
		},
		relationshipTypes,
		matches: narrowed ? explorer.results.map((entry) => entry.id) : null,
		matched: explorer.matched,
		filters: {
			q: explorer.filters.q,
			kind: explorer.filters.kind,
			maturity: explorer.filters.maturity,
			group: explorer.filters.group,
		},
		lexicalNote: finderLexicalNote(explorer.filters.q, registry),
		options: { ...explorer.options, relationshipTypes: [...RELATIONSHIP_TYPES] },
		registryDigest: explorer.registryDigest,
		notFound: explorer.notFound,
		projectionRefused: explorer.projectionRefused,
		selected,
		landmarks: landmarksOf(atlas),
	};
}

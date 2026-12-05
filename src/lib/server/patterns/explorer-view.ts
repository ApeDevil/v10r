/**
 * The human Pattern Explorer's view model (`/ontology/<id>`, the Ontology Atlas's Anatomy), POE Slice 6.
 *
 * A thin projection over the same functions the agents use: the catalog and focus come from
 * `explorePatterns` (the `explore_patterns` tool, also rendered by its MCP App View), the search
 * ranks with `scorePatterns` (the `search_patterns` lexical ranking), the maturity filter reads
 * `maturityOf`. No graph walk, ranking or derivation of its own.
 *
 * The URL is the state: `id` (the selection), `view` (the perspective), `q`, `kind`, `maturity`,
 * `group` and repeated `cond=<condition id>:<satisfied|unsatisfied>`. Changing the perspective keeps
 * the selection, the search and the filters.
 */
import { DERIVED_MATURITIES } from '#patterns/evidence/derive-maturity.ts';
import { EXPLORER_PERSPECTIVES, type ExplorerPerspective, PERSPECTIVE_TEXT } from '#patterns/explorer-perspectives.ts';
import {
	type ExploredPattern,
	type ExploreOptions,
	explorePatterns,
	type PatternExploration,
} from '#patterns/pattern-explorer.ts';
import { registryDigest } from '#patterns/registry-digest.ts';
import { ENTITY_KINDS, maturityOf } from '#patterns/schema.ts';
import { scorePatterns } from '#patterns/search.ts';
import { REGISTRY, type Registry } from './registry';

/** Results shown before "show all": progressive disclosure, never the whole registry at once. */
export const EXPLORER_PAGE_SIZE = 24;

export interface ExplorerFilters {
	q: string;
	kind: string;
	maturity: string;
	group: string;
	all: boolean;
}

export interface ExplorerView {
	registryDigest: string;
	total: number;
	perspective: ExplorerPerspective;
	perspectives: { id: ExplorerPerspective; label: string; question: string }[];
	filters: ExplorerFilters;
	options: { kinds: string[]; maturities: string[]; groups: { id: string; title: string }[] };
	results: ExploredPattern[];
	matched: number;
	/** Null without a selection: the overview is shown instead. */
	focus: Extract<PatternExploration, { kind: 'focus' }> | null;
	overview: Extract<PatternExploration, { kind: 'overview' }>;
	conditions: { id: string; state: 'satisfied' | 'unsatisfied' }[];
	notFound: string | null;
	projectionRefused: string[] | null;
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
	value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

export function explorerView(
	params: URLSearchParams,
	registry: Registry = REGISTRY,
	/** The site's page declarations (workflow tutorials), supplied by the adapter. */
	appliedBy?: ExploreOptions['appliedBy'],
	/** The readings computed for the selection; by default the one the address asks for. */
	read?: readonly ExplorerPerspective[],
): ExplorerView {
	const perspective = oneOf(params.get('view'), EXPLORER_PERSPECTIVES, 'composition');
	const overview = explorePatterns(registry, {}, { catalog: true });
	if (!overview.ok || overview.exploration.kind !== 'overview') throw new Error('the explorer overview failed');
	const filters: ExplorerFilters = {
		q: (params.get('q') ?? '').slice(0, 200),
		kind: oneOf(params.get('kind'), ['', ...ENTITY_KINDS], ''),
		maturity: oneOf(params.get('maturity'), ['', ...DERIVED_MATURITIES], ''),
		group: oneOf(params.get('group'), ['', ...registry.groups.map((group) => group.id)], ''),
		all: params.get('all') === '1',
	};
	const groupOf = new Map(registry.categories.map((category) => [category.id, category.group]));
	const keep = (entry: ExploredPattern) =>
		(filters.kind === '' || entry.kind === filters.kind) &&
		(filters.maturity === '' || maturityOf(registry, entry.id) === filters.maturity) &&
		(filters.group === '' || groupOf.get(entry.category) === filters.group);
	const catalog = overview.exploration.catalog ?? [];
	const byId = new Map(catalog.map((entry) => [entry.id, entry]));
	const ranked = filters.q.trim()
		? scorePatterns(filters.q, registry.patterns)
				.map((scored) => byId.get(scored.pattern.id))
				.filter((entry): entry is ExploredPattern => entry !== undefined)
		: catalog;
	const matching = ranked.filter(keep);

	const conditions = params
		.getAll('cond')
		.map((value) => value.split(':'))
		.filter(([id, state]) => id && (state === 'satisfied' || state === 'unsatisfied'))
		.slice(0, 20)
		.map(([id, state]) => ({ id, state: state as 'satisfied' | 'unsatisfied' }));
	const id = params.get('id');
	let focus: ExplorerView['focus'] = null;
	let notFound: string | null = null;
	if (id) {
		const outcome = explorePatterns(
			registry,
			{ id },
			{
				conditions: new Map(conditions.map((entry) => [entry.id, entry.state])),
				perspectives: read ? [...read] : [perspective],
				appliedBy,
			},
		);
		if (outcome.ok && outcome.exploration.kind === 'focus') focus = outcome.exploration;
		else notFound = id.slice(0, 120);
	}
	return {
		registryDigest: registryDigest(registry),
		total: catalog.length,
		perspective,
		perspectives: EXPLORER_PERSPECTIVES.map((perspective) => ({ id: perspective, ...PERSPECTIVE_TEXT[perspective] })),
		filters,
		options: {
			kinds: [...ENTITY_KINDS],
			maturities: [...DERIVED_MATURITIES],
			groups: registry.groups.map((group) => ({ id: group.id, title: group.title })),
		},
		results: filters.all ? matching : matching.slice(0, EXPLORER_PAGE_SIZE),
		matched: matching.length,
		focus,
		// The finder holds the catalog; the overview panel needs only the hubs and categories.
		overview: { ...overview.exploration, catalog: undefined },
		conditions,
		notFound,
		projectionRefused: registry.verificationRefused ?? null,
	};
}

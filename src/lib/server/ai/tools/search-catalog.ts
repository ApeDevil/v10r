/**
 * search_catalog — model looks up the project's quick-search catalog (pages,
 * showcases/components, doc sections, blog posts) and gets back EXACT canonical
 * paths it may cite. This is the chatbot's authoritative door to the surfaces the
 * ⌘K palette already knows; it composes the SAME in-process catalog the palette
 * and `/api/search` use — no embedding, no separate index, no drift.
 *
 * Deterministic & read-only: the static lane (`buildSearchIndex` → `match`) covers
 * page/showcase/section/doc titles; the server lane (`searchContent`) adds doc
 * bodies + live blog FTS. Results are deduped (server hit wins — richer snippet).
 *
 * `locale` and `authCeiling` are captured in the closure — the model cannot forge
 * them. The optional `sink` records the full surfaced rows so the orchestrator can
 * (a) ground citation chips and (b) run the surface verifier. No `userId` needed:
 * the catalog is project-global and visibility is governed by `authCeiling`.
 *
 * ONE DOOR: `searchCatalogRecords` is the search itself — the tool's `execute` and the
 * context assembly's navigation grounding (`<catalog-results>`, which answers "where is…"
 * before the model spends a step asking) both call it, so a path surfaced either way is
 * the same verified row.
 */

import { jsonSchema, tool } from 'ai';
import type { Locale } from '#lib/i18n/index.ts';
import { match, toResult } from '#lib/search/match.ts';
import type { SearchResult, SearchSurface } from '#lib/search/types.ts';
import { describeAiFailure } from '#lib/server/ai/errors.ts';
import { buildSearchIndex, searchContent } from '#lib/server/search/index.ts';
import type { ActorRole } from '#lib/types/actor-role.ts';

// Tool metadata (name → risk) lives in the declarative `TOOL_MANIFEST` in `tools/index.ts`.

/**
 * Side-channel that captures the full `SearchResult` rows surfaced this turn — with the
 * tool call that returned them when a tool did the surfacing (a lane records without one).
 */
export interface CatalogSink {
	record(rows: SearchResult[], toolCallId?: string): void;
}

interface ToolInput {
	query: string;
	surface?: SearchSurface | null;
	limit?: number;
}

const DEFAULT_LIMIT = 6;
const MAX_LIMIT = 8;
/** Slightly higher cap for browse/enumerate so "what showcases exist" isn't cut to 6. */
const BROWSE_LIMIT = 8;

/** Tokens that signal "list everything" rather than a keyword search. */
const BROWSE_TOKENS = new Set(['*', 'all', '_', 'list', 'everything', '.*', '%']);

/**
 * Browse/enumerate intent: an empty query, or an obvious list-all token. In this
 * mode the keyword matcher (substring scoring) returns nothing for `"*"`, so we
 * bypass it and return entries straight from the static index.
 */
function isBrowseIntent(q: string): boolean {
	return q === '' || BROWSE_TOKENS.has(q.toLowerCase());
}

/** Auth scopes a given role may see. Today every record is `public`, so this is a
 * structural no-op gate — but it keeps the bot honest if user/admin surfaces appear. */
function allowedScopes(authCeiling: ActorRole | null): Set<SearchRecordScope> {
	if (authCeiling === 'admin') return new Set(['public', 'user', 'admin']);
	if (authCeiling) return new Set(['public', 'user']);
	return new Set(['public']);
}

type SearchRecordScope = 'public' | 'user' | 'admin';

/** `surface:path:anchor` — the dedupe key shared with the palette + /search merge. */
function dedupeKey(r: SearchResult): string {
	return `${r.surface}:${r.path}:${r.anchor ?? ''}`;
}

/** Coarse `scope` for the server lane; only `doc`/`blog`/all reach `searchContent`. */
function scopeFor(surface: SearchSurface | null | undefined): 'all' | 'docs' | 'blog' {
	if (surface === 'doc') return 'docs';
	if (surface === 'blog') return 'blog';
	return 'all';
}

export interface CatalogSearchOptions {
	locale: Locale;
	authCeiling: ActorRole | null;
	/** Restrict to one surface; `null` searches all of them. */
	surface: SearchSurface | null;
	/** Result cap; browse mode clamps it to `BROWSE_LIMIT`. */
	limit?: number;
	sink?: CatalogSink;
	/** The tool call running this search, so the sink can attribute the rows to it. */
	toolCallId?: string;
}

/**
 * Search the catalog: static lane (titles, the only lane carrying `authScope`) merged with
 * the server lane (doc bodies + live blog FTS) exactly as the palette and `/search` merge
 * them; a blank or list-all query browses the static index instead. Surfaced rows are
 * recorded into `sink`. Throws when a lane fails — callers own the degrade.
 */
export async function searchCatalogRecords(query: string, options: CatalogSearchOptions): Promise<SearchResult[]> {
	const { locale, authCeiling, surface, limit, sink, toolCallId } = options;
	const q = query.trim();
	const scopes = allowedScopes(authCeiling);

	// Static lane — page/showcase/section/doc titles, the only lane carrying authScope.
	const records = buildSearchIndex(locale).filter(
		(r) => scopes.has(r.authScope) && (!surface || r.surface === surface),
	);

	// Browse / enumerate mode — empty query or a list-all token (e.g. "*").
	// The keyword matcher scores by substring overlap and would return nothing
	// for "*", so we bypass match() AND the FTS lane and return the static index
	// directly (filtered by scope + surface), sliced to the browse cap. This is
	// what answers "what showcases/pages/docs does this project have?".
	if (isBrowseIntent(q)) {
		const browseCap = Math.min(Math.max(1, limit ?? BROWSE_LIMIT), BROWSE_LIMIT);
		// Project records to the wire `SearchResult` shape (score 0 — browse is
		// unranked) so the sink + projection match the keyword path exactly.
		const browsed = records.slice(0, browseCap).map((r) => toResult(r, 0));
		sink?.record(browsed, toolCallId);
		return browsed;
	}

	const cap = Math.min(Math.max(1, limit ?? DEFAULT_LIMIT), MAX_LIMIT);
	const staticHits = match(records, q, cap);

	// Server lane — doc bodies + live blog FTS (snippets). Skipped for page/showcase/section.
	const needsServer = surface === null || surface === 'doc' || surface === 'blog';
	const serverHits = needsServer ? await searchContent(q, { locale, limit: cap, scope: scopeFor(surface) }) : [];

	// Merge: server hit wins (richer snippet), mirroring the palette/`/search` merge.
	const byKey = new Map<string, SearchResult>();
	for (const r of staticHits) byKey.set(dedupeKey(r), r);
	for (const r of serverHits) byKey.set(dedupeKey(r), r);

	const merged = Array.from(byKey.values())
		.sort((a, b) => b.score - a.score)
		.slice(0, cap);

	sink?.record(merged, toolCallId);
	return merged;
}

/** The wire shape the model reads — the surfaced row minus the client-only fields. */
function toToolResult(r: SearchResult) {
	return {
		surface: r.surface,
		title: r.title,
		path: r.path,
		anchor: r.anchor,
		breadcrumb: r.breadcrumb,
		snippet: r.snippet ? r.snippet.slice(0, 140) : null,
		icon: r.icon,
		badge: r.badge,
	};
}

export function createSearchCatalogTool(locale: Locale, authCeiling: ActorRole | null, sink?: CatalogSink) {
	return {
		search_catalog: tool({
			description:
				'Find existing pages, showcase/component demos, doc sections, and blog posts in this ' +
				'project and return their EXACT canonical paths. Use this to locate a surface or to cite ' +
				'a link (e.g. "where is the Button component", "what domains exist", "blog posts about RAG"). ' +
				'To ENUMERATE / LIST everything of a kind (e.g. "what showcases / pages / docs does this ' +
				'project have"), pass query "*" (or an empty query) and set `surface` to the kind you want ' +
				'to list ("showcase", "page", "doc", "blog", "section"); omit `surface` to list across all kinds. ' +
				'This is the SAME index that powers the site search palette. ' +
				'Use ONLY to find WHERE something lives — do NOT use it to explain how something works ' +
				'internally (search_project_docs does that). Only cite paths this tool returns; never invent one.',
			inputSchema: jsonSchema<ToolInput>({
				type: 'object',
				additionalProperties: false,
				properties: {
					query: {
						type: 'string',
						description: 'What to find. Natural language or keywords, e.g. "switch component" or "drizzle push".',
					},
					surface: {
						// Plain scalar enum — Groq's constrained tool-call decoder rejects array
						// (`['string','null']`) types and `null` enum members. The param is optional,
						// so OMITTING it already means "all surfaces" (execute coerces to null).
						type: 'string',
						enum: ['page', 'showcase', 'section', 'doc', 'blog'],
						description:
							'Restrict to one surface. Omit to search all. Use "showcase" for component/feature demos, ' +
							'"doc" for documentation, "blog" for articles, "page" for top-level routes.',
					},
					limit: {
						type: 'number',
						minimum: 1,
						maximum: MAX_LIMIT,
						description: `Max results (default ${DEFAULT_LIMIT}).`,
					},
				},
				required: ['query'],
			}),
			execute: async ({ query, surface, limit }, { toolCallId }) => {
				try {
					const q = typeof query === 'string' ? query : '';
					const results = await searchCatalogRecords(q, {
						locale,
						authCeiling,
						surface: surface ?? null,
						limit,
						sink,
						toolCallId,
					});
					return { results: results.map(toToolResult) };
				} catch (err) {
					console.error(`[ai:tool:search_catalog] failed ${describeAiFailure(err)}`);
					return { results: [], error: 'Catalog search failed.' };
				}
			},
		}),
	};
}

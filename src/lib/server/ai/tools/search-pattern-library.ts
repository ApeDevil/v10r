/**
 * search_pattern_library — model looks up the canonical v10r pattern registry
 * (the SAME `pattern-library/registry.json` both MCP runtimes serve) and gets back
 * pattern records with their citable `/docs/pattern-library/<id>` page.
 *
 * Named `search_pattern_library`, NOT `search_patterns` — that name is the live
 * MCP tool on the hosted + stdio surfaces, and reusing it here would make prose,
 * admin dashboards, and telemetry ambiguous about which tool ran.
 *
 * Pure and zero-I/O like `search_catalog`: `scorePatterns` over the static
 * registry import — no embedding, no DB round-trip, no drift from the MCP.
 * Deep-tier rows carry invariants + emulation notes (bounded: ≤11 deep records
 * exist); light rows are index pointers. The optional `sink` records surfaced
 * rows so the orchestrator can ground citation chips exactly as it does for
 * `search_catalog` / `search_project_docs`.
 */

import { jsonSchema, tool } from 'ai';
import type { Locale } from '#lib/i18n/index.ts';
import type { SearchResult } from '#lib/search/types.ts';
import { describeAiFailure } from '#lib/server/ai/errors.ts';
import { CATEGORIES, PATTERNS, type PatternRecord, REGISTRY } from '#lib/server/patterns/index.ts';
import { maturityText } from '#patterns/evidence/evidence-text.ts';
import { needsSummary } from '#patterns/infrastructure-needs.ts';
import { graphOf } from '#patterns/pattern-graph.ts';
import { type Candidate, discover } from '#patterns/planner.ts';
import type { CatalogSink } from './search-catalog';

interface ToolInput {
	query: string;
	category?: string;
	limit?: number;
}

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 8;

/** Tokens that signal "list everything" rather than a keyword search. */
const BROWSE_TOKENS = new Set(['*', 'all', '_', 'list', 'everything', '.*', '%']);

const PAGES_BASE = '/docs/pattern-library';

/**
 * One registry record as Vely reads it — the same canonical facts the Pattern MCP prints: its
 * kind (a pattern is implemented, a workflow performed, a principle applied), typed
 * relationships, needs by level, and, for a search hit, which evidence matched (a record that
 * names or declares the capability owns it; a keyword or description match is only related).
 */
export function patternLibraryRow(pattern: PatternRecord, candidate?: Candidate) {
	return {
		id: pattern.id,
		kind: pattern.kind,
		title: pattern.title,
		category: pattern.category,
		tier: pattern.tier,
		// Derived from evidence, with its health: the same wording the Pattern MCP prints.
		maturity: maturityText(REGISTRY, pattern.id),
		summary: pattern.summary,
		when_to_use: pattern.when_to_use,
		path: `${PAGES_BASE}/${pattern.id}`,
		docs: pattern.docs.map((ref) => ref.path),
		showcases: pattern.evidence.filter((entry) => entry.kind === 'showcase').map((entry) => entry.path),
		// Structural facts are tier-independent: every record states its infrastructure needs.
		needs: needsSummary(graphOf(REGISTRY).needs(pattern.id), { condition: true }),
		// What adopting it builds on and contains — typed, so a foundation never reads as a part.
		builds_on: pattern.builds_on.map((entry) => entry.id),
		composes: pattern.composes.map((entry) => (entry.level === 'required' ? entry.id : `${entry.id} (${entry.level})`)),
		...(pattern.specializes ? { specializes: pattern.specializes.id } : {}),
		...(pattern.references.length > 0 ? { references: pattern.references.map((entry) => entry.id) } : {}),
		...(candidate
			? {
					match: {
						evidence: candidate.evidence,
						owns: candidate.complete && (candidate.evidence === 'name' || candidate.evidence === 'capability'),
						matched: candidate.matched.slice(0, 3),
						strength: candidate.strength,
						...(candidate.synonyms.length > 0 ? { lexicon: candidate.synonyms.slice(0, 3) } : {}),
					},
				}
			: {}),
		// Deep-only depth: at most ~11 records carry these, so the context cost is
		// bounded — and they are this tool's unique value over plain doc search.
		...(pattern.tier === 'deep'
			? {
					avoid_when: pattern.avoid_when,
					invariants: pattern.invariants,
					emulation_notes: pattern.emulation_notes,
				}
			: {}),
	};
}

function toSinkRow(pattern: PatternRecord, locale: Locale, score: number): SearchResult {
	return {
		id: `pattern:${pattern.id}`,
		surface: 'doc',
		title: pattern.title,
		path: `${PAGES_BASE}/${pattern.id}`,
		anchor: null,
		breadcrumb: ['Docs', 'Pattern Library'],
		snippet: pattern.summary.slice(0, 140),
		highlight: [],
		locale,
		badge: locale === 'en' ? null : 'en-fallback',
		score,
	};
}

export function createSearchPatternLibraryTool(locale: Locale, sink?: CatalogSink) {
	return {
		search_pattern_library: tool({
			description:
				'Look up the canonical v10r PATTERN registry — the curated map of every proven pattern in this ' +
				'project (deep cards with invariants/emulation notes, plus index rows). Use it when ' +
				'the user asks WHICH pattern covers a capability, what patterns exist, or how to emulate one ' +
				'(e.g. "which pattern covers rate limiting", "what AI patterns does v10r have"). ' +
				'To list a whole category pass query "*" with `category`. Cite the returned `path` ' +
				'(/docs/pattern-library/<id>) when referencing a pattern. For WHERE a page lives use ' +
				'search_catalog; for prose explanations use search_project_docs.',
			inputSchema: jsonSchema<ToolInput>({
				type: 'object',
				additionalProperties: false,
				properties: {
					query: {
						type: 'string',
						description:
							'Capability, feature, or concept to find a pattern for — e.g. "background jobs" or "captcha". Pass "*" to browse.',
					},
					category: {
						type: 'string',
						description:
							'Optional exact category filter — a category id from any result, e.g. "ai", "analytics", "app-shell".',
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
			execute: async ({ query, category, limit }, { toolCallId }) => {
				try {
					const q = typeof query === 'string' ? query.trim() : '';
					const cap = Math.min(Math.max(1, limit ?? DEFAULT_LIMIT), MAX_LIMIT);
					if (category !== undefined && !CATEGORIES.some((entry) => entry.id === category)) {
						return {
							results: [],
							error: `Unknown category "${category}". Valid: ${CATEGORIES.map((entry) => entry.id).join(', ')}.`,
						};
					}
					const pool = category ? PATTERNS.filter((pattern) => pattern.category === category) : PATTERNS;

					// Browse/enumerate: registry order (deep-first within category by construction).
					if (q === '' || BROWSE_TOKENS.has(q.toLowerCase())) {
						const browsed = pool.slice(0, cap);
						sink?.record(
							browsed.map((pattern) => toSinkRow(pattern, locale, 0)),
							toolCallId,
						);
						return { results: browsed.map((pattern) => patternLibraryRow(pattern)), total: pool.length };
					}

					// The whole registry is the corpus (IDF is a property of the library), the category a filter.
					// The same discovery the Pattern MCP plans from: ranking, grade and evidence class.
					const byId = new Map(PATTERNS.map((pattern) => [pattern.id, pattern]));
					const scored = discover(REGISTRY, q, PATTERNS.length)
						.filter((hit) => !category || byId.get(hit.id)?.category === category)
						.slice(0, cap);
					sink?.record(
						scored.map((hit) => toSinkRow(byId.get(hit.id) as PatternRecord, locale, hit.score)),
						toolCallId,
					);
					return { results: scored.map((hit) => patternLibraryRow(byId.get(hit.id) as PatternRecord, hit)) };
				} catch (err) {
					console.error(`[ai:tool:search_pattern_library] failed ${describeAiFailure(err)}`);
					return { results: [], error: 'Pattern search failed.' };
				}
			},
		}),
	};
}

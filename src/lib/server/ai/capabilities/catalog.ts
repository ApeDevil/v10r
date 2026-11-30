/**
 * catalog — the project's quick-search catalog (pages, showcases, doc sections, blog posts)
 * as the ONLY authoritative source of project paths.
 *
 * A compact, path-free `<catalog-map>` orients the model on every turn so it knows the
 * catalog exists and when to reach for `search_catalog`; the tool returns exact canonical
 * paths. After the answer, the capability verifies every project path it names: a row a
 * tool (or the navigation lane) surfaced this turn is `cited`; a path nothing surfaced is
 * recorded as exactly that — the answer's claim, not the turn's.
 */
import type { SearchResult } from '#lib/search/types.ts';
import { buildSearchIndex, formatCatalogMap } from '#lib/server/search/index.ts';
import type { GroundingSourceId } from '#lib/types/assistant-profile.ts';
import type { CitationRecord, GroundingItem, GroundingSource } from '#lib/types/turn-trace.ts';
import { verifyCatalogCitations } from '../catalog-citations';
import { type AssistantCapability, catalogSink } from '../profile/profile';
import { createSearchCatalogTool } from '../tools/search-catalog';

/** A catalog row as a grounding item: the row is its own body, the path is what a citation names. */
export function catalogGroundingItem(row: SearchResult, rank: number, state: GroundingItem['state']): GroundingItem {
	return {
		id: row.id,
		kind: 'catalog',
		title: row.title,
		score: row.score,
		rank,
		state,
		path: row.path,
		catalog: {
			surface: row.surface,
			anchor: row.anchor,
			breadcrumb: row.breadcrumb,
			icon: row.icon,
			badge: row.badge,
			locale: row.locale,
		},
	};
}

export const catalog: AssistantCapability = {
	id: 'catalog',
	when: 'always — the map orients every turn; the tool mounts when tools are',
	guidance: `Project catalog rules:
1. To find WHERE a page, component/showcase, doc, or blog post lives — or to give the user a link — call \`search_catalog\`. It returns exact canonical paths.
2. Emit a path or link ONLY if it appears verbatim in a catalog, docs or pattern tool result from THIS turn, or in a <catalog-results> block. NEVER invent or guess a path.
3. If \`search_catalog\` returns nothing for what the user asked, say it isn't in the catalog — do not fabricate a plausible URL.
4. Use \`search_catalog\` for navigation / "what exists"; use the retrieved documentation for explaining how something works.
5. Route each question to its section in the <catalog-map> before answering:
   - What v10r / Velociraptor is, or what the home page shows → Home and the project overview.
   - A feature demo (a component, Dynamic Attributes, the Desk, 3D, hover cards, …) → its showcase, then the docs behind it.
   - Office work with AI — Excel, PowerPoint, setting up a folder for an AI job, which AI tool to use → the Workflows tutorials. Answer in plain language for someone who does not code: no git, no repository, no terminal commands. The PIM sheet-transform pattern in the docs is a developer pattern; bring it up only when the user asks about product data (PIM) or about building such a tool.
   - Engineering a system before building it (where code runs, how parts talk, where data lives) → Studio and its Architecture Engineering area.
   - How v10r is built, its stack and its patterns → the docs and the pattern registry.`,
	sources: ['catalog'],
	activates: () => ({ active: true }),
	// The map is static per locale — the same for every user, so it sits in the stable prefix.
	grounding: async (turn) => ({
		blocks: [{ id: 'catalog-map', section: 'grounding', text: formatCatalogMap(turn.locale), stable: true }],
	}),
	tools: (turn, state) => createSearchCatalogTool(turn.locale, turn.authCeiling, catalogSink(state, 'catalog')),
	// The rows the tools surfaced join the grounding as executed items, each naming the tool
	// call that returned it (the navigation lane's own rows are already recorded as included,
	// so the skip below never reaches them); the paths the answer names become citations; any
	// project path the model emitted that nothing surfaced is recorded as exactly that.
	verify: async (answer, turn, state) => {
		const citations: CitationRecord[] = [];
		const updated = new Map<GroundingSourceId, GroundingSource>();
		for (const { row, source, toolCallId } of state.surfacedCatalog.values()) {
			const existing = updated.get(source) ?? state.grounding.get(source);
			if (existing?.items.some((item) => item.id === row.id)) continue;
			const items = existing?.items ?? [];
			updated.set(source, {
				...(existing ?? { id: source }),
				ran: true,
				items: [
					...items,
					{ ...catalogGroundingItem(row, items.length, 'executed'), ...(toolCallId ? { toolCallId } : {}) },
				],
			});
		}
		for (const { row, source } of state.surfacedCatalog.values()) {
			if (answer.includes(row.path)) citations.push({ itemId: row.id, source, match: 'path', path: row.path });
		}
		// Passages that ENTERED the prompt (not merely considered) carry their page: a path the
		// answer names from one is cited to that passage, its resource beside it.
		const surfacedPaths = new Set(Array.from(state.surfacedCatalog.values(), ({ row }) => row.path));
		const cited = new Set<string>();
		for (const item of state.grounding.get('project-docs')?.items ?? []) {
			if (item.state !== 'included' || !item.path) continue;
			surfacedPaths.add(item.path);
			if (cited.has(item.path) || !answer.includes(item.path)) continue;
			cited.add(item.path);
			citations.push({
				itemId: item.id,
				source: 'project-docs',
				match: 'path',
				path: item.path,
				...(item.resourceKey ? { resourceKey: item.resourceKey } : {}),
			});
		}
		const knownPaths = new Set(buildSearchIndex(turn.locale).map((r) => r.path));
		for (const verdict of verifyCatalogCitations(answer, surfacedPaths, knownPaths).verdicts) {
			if (verdict.status === 'exists') continue;
			citations.push({
				itemId: verdict.path,
				source: 'catalog',
				match: 'unsurfaced',
				path: verdict.path,
				known: verdict.status === 'drifted',
			});
		}
		return { citations, grounding: [...updated.values()] };
	},
};

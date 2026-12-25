/**
 * Hand-curated projections of the MCP server's nine tool definitions
 * (`pattern-library/query.ts`, served by both transports) and its handshake
 * sequence (mcp/smoke.ts) for the Pattern MCP showcase. Curated literals, not
 * the schemas themselves, because the card wording is written for people;
 * tool-cards.drift.test.ts pins tool names AND parameter names to the live
 * definitions, so neither a new tool nor a new parameter can land silently.
 */
export interface ToolCard {
	name: string;
	icon: string;
	summary: string;
	params: Array<{ name: string; detail: string }>;
}

export const TOOL_CARDS: ToolCard[] = [
	{
		name: 'search_patterns',
		icon: 'i-lucide-search',
		summary:
			'Search the pattern library by capability, feature, or concept — the entry point; follow up with get_pattern.',
		params: [
			{ name: 'query', detail: 'natural-language or keyword query (required); "*" browses the category map' },
			{ name: 'limit', detail: 'max results, 1–50, default 5' },
			{ name: 'detail', detail: 'ids · compact (+ requirements, contraindication) · summary (default)' },
			{ name: 'category', detail: 'optional exact filter, e.g. ai, velocity-data, integrity-truth' },
			{ name: 'tier', detail: 'optional filter: deep (full emulation cards) or light' },
			{ name: 'maturity', detail: 'optional filter: proven, implemented, planned' },
			{ name: 'terms', detail: 'optional: how the Domain Lexicon read each word of the query' },
		],
	},
	{
		name: 'get_pattern',
		icon: 'i-lucide-file-text',
		summary:
			'Fetch the full curated card for one pattern: docs, code entry points, tests, showcase proof, invariants, emulation notes.',
		params: [
			{ name: 'id', detail: 'exact pattern id, e.g. "layered-rag"' },
			{ name: 'ids', detail: 'instead of id: up to 5 cards in one call' },
			{ name: 'sections', detail: 'only these card parts; withheld ones are named, invariants loudest' },
		],
	},
	{
		name: 'get_file_excerpt',
		icon: 'i-lucide-file-code',
		summary:
			'Read a bounded excerpt of a referenced repo file, with its line range. Secret paths and traversal are rejected.',
		params: [
			{ name: 'path', detail: 'repo-relative path (required); a #heading suffix reads that section' },
			{ name: 'section', detail: 'one markdown heading or code declaration instead of a line range' },
			{ name: 'start_line', detail: '1-based start line, default 1' },
			{ name: 'line_count', detail: '1–250 lines, default 100' },
		],
	},
	{
		name: 'trace_capability',
		icon: 'i-lucide-route',
		summary: 'Trace a capability end-to-end: concept → docs → code → tests → showcase proof, with invariants attached.',
		params: [{ name: 'capability', detail: 'capability or concept to trace (required)' }],
	},
	{
		name: 'recommend_emulation_plan',
		icon: 'i-lucide-list-checks',
		summary:
			'Plan an emulation in three explained stages — selection per request (or an explicit ambiguity), then deterministic assembly through the pattern graph, every step with its reason.',
		params: [
			{ name: 'capabilities', detail: 'what the target needs, in words — each selected and explained' },
			{ name: 'ids', detail: 'canonical record ids to plan exactly; unknown ids reported, never aliased' },
			{ name: 'conditions', detail: 'settled conditions by the id a plan prints; unknown ones left out' },
			{ name: 'select', detail: 'optional or conditional constituents to adopt' },
			{ name: 'exclude', detail: 'records the target refuses — a step needing one is a conflict' },
			{ name: 'target_infra', detail: 'infrastructure the target has' },
			{ name: 'target_lacks', detail: 'infrastructure it lacks — steps needing it are blocked' },
			{ name: 'target_has', detail: 'records it already has an equivalent of — not built again' },
			{ name: 'detail', detail: 'compact (default) · full (docs, code, tests, invariants per step)' },
		],
	},
	{
		name: 'explore_patterns',
		icon: 'i-lucide-git-fork',
		summary:
			'Explore the relationship graph — one pattern with what adopting it builds and what builds on it, or the whole graph by category; an interactive View where the host supports MCP Apps.',
		params: [
			{ name: 'id', detail: 'a pattern id; omit for the overview' },
			{
				name: 'view',
				detail: 'with an id, one explorer perspective: taxonomy, composition, dependencies, evidence or adoption',
			},
		],
	},
	{
		name: 'explore_architecture',
		icon: 'i-lucide-compass',
		summary:
			'Recommend an architecture for a workload — deterministic decision records: the rule that chose each approach, the alternatives, missing information and evidence kinds.',
		params: [
			{ name: 'profile', detail: 'workload factors; an omitted factor stays unknown and is reported' },
			{ name: 'example', detail: 'start from one of the ten example workloads' },
			{ name: 'include_model', detail: 'also return a starting architecture model, default false' },
			{ name: 'include_cost', detail: 'also compare the alternatives at scale, default false' },
			{ name: 'demand', detail: 'a monthly demand mix: fit the six reference architectures to it' },
		],
	},
	{
		name: 'check_architecture',
		icon: 'i-lucide-shield-check',
		summary:
			'Statically check an architecture model — errors, warnings, unknowns and recommendations, security apart; nothing executed or measured.',
		params: [{ name: 'model', detail: 'an architecture model or an exported { model, layout } file (required)' }],
	},
	{
		name: 'validate_snippet',
		icon: 'i-lucide-badge-check',
		summary:
			'Check a Svelte/TS snippet against v10r conventions (runes, component-first, tokens, Valibot) — loop until clean.',
		params: [
			{ name: 'snippet', detail: 'code to validate, at most 20000 chars (required)' },
			{ name: 'language', detail: "'svelte' or 'ts', default 'svelte'" },
		],
	},
];

export interface HandshakeStep {
	method: string;
	kind: 'request' | 'notification';
	purpose: string;
}

/** The real client → server sequence, as exercised by mcp/smoke.ts. */
export const HANDSHAKE_STEPS: HandshakeStep[] = [
	{
		method: 'initialize',
		kind: 'request',
		purpose: 'Protocol version negotiation; the server returns capabilities, serverInfo, and its instructions text.',
	},
	{
		method: 'notifications/initialized',
		kind: 'notification',
		purpose: 'Client signals readiness. Notifications never get a reply.',
	},
	{
		method: 'tools/list',
		kind: 'request',
		purpose: 'Returns the nine tool definitions — name, description, and inputSchema only.',
	},
	{
		method: 'tools/call',
		kind: 'request',
		purpose: 'Executes one tool; repeated per invocation. Failures come back as isError results, never crashes.',
	},
];

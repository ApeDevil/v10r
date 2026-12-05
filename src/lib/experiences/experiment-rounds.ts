/**
 * The experimental rounds of the portable-experience qualification: which mechanisms a page
 * offers in each, so that one mechanism's test is never coloured by another's presence.
 *
 * | Round | Site tools (WebMCP) | Discovery hints on the page | Handoff names the MCP server | Host connection to the MCP server |
 * |-------|---------------------|-----------------------------|------------------------------|-----------------------------------|
 * | R0    | no                  | no                          | no                           | none                              |
 * | R1    | yes                 | no                          | no                           | none                              |
 * | R2    | no                  | yes                         | yes                          | none (the endpoint is public)     |
 * | R3    | no                  | yes                         | yes                          | added by the person, no auth      |
 * | R4    | yes                 | yes                         | yes                          | added by the person, no auth      |
 * | R5    | as R4               | as R4                       | as R4                        | as R4, compared across hosts      |
 *
 * "Discovery hints" are what the experiment adds to a page for readers: schema.org JSON-LD, the
 * `alternate` JSON link and handoff text that names the MCP endpoint. A host's connection is the
 * person's act in the host, so it is a condition of the round, not something a page can switch;
 * the page states it. The domain-level discovery documents (`/.well-known/ai-catalog.json`, the
 * server card) exist in every round unless the whole surface is switched off.
 *
 * A page that nobody pinned shows the public default, R4. A round is pinned per browser with a
 * session cookie (`/api/experiences/round/<round>`), shown on every experience page while pinned,
 * so a tester always sees which round they are in.
 */

export const EXPERIMENT_ROUNDS = ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'] as const;
export type ExperimentRound = (typeof EXPERIMENT_ROUNDS)[number];

/** What an unpinned page offers: every mechanism. */
export const DEFAULT_ROUND: ExperimentRound = 'r4';

/** The session cookie a pinned round lives in. */
export const ROUND_COOKIE = 'v10r_experience_round';

export interface RoundConfiguration {
	round: ExperimentRound;
	code: string;
	title: string;
	/** What the round isolates. */
	purpose: string;
	siteTools: boolean;
	discoveryHints: boolean;
	handoffNamesMcp: boolean;
	/** What the person must (not) have done in the AI host. */
	hostConnection: string;
}

export const ROUND_CONFIGURATIONS: Readonly<Record<ExperimentRound, RoundConfiguration>> = {
	r0: {
		round: 'r0',
		code: 'R0',
		title: 'Ordinary public website',
		purpose: 'What an AI host makes of the plain page: no site tools, no structured hints, no MCP.',
		siteTools: false,
		discoveryHints: false,
		handoffNamesMcp: false,
		hostConnection: 'No experiences MCP server added in the host.',
	},
	r1: {
		round: 'r1',
		code: 'R1',
		title: 'WebMCP only',
		purpose: 'Site tools in the page, nothing else: what an in-browser agent can do through WebMCP alone.',
		siteTools: true,
		discoveryHints: false,
		handoffNamesMcp: false,
		hostConnection:
			'No experiences MCP server added in the host; use a browser with WebMCP (ChatGPT desktop browser, Chrome or Edge origin trial or flag).',
	},
	r2: {
		round: 'r2',
		code: 'R2',
		title: 'Unconnected open MCP',
		purpose:
			'The public endpoint and the page hints exist, but the host was not told about the server: does anything find or use it?',
		siteTools: false,
		discoveryHints: true,
		handoffNamesMcp: true,
		hostConnection: 'No experiences MCP server added in the host.',
	},
	r3: {
		round: 'r3',
		code: 'R3',
		title: 'Connected open MCP',
		purpose:
			'The person added the server in the host, with no authentication: tools, the MCP Apps View and handoff through MCP.',
		siteTools: false,
		discoveryHints: true,
		handoffNamesMcp: true,
		hostConnection: 'Experiences MCP server added in the host (URL /api/mcp/experiences, no authentication).',
	},
	r4: {
		round: 'r4',
		code: 'R4',
		title: 'Combined capabilities',
		purpose: 'Site tools and the connected server together: handoff in both directions between the page and the host.',
		siteTools: true,
		discoveryHints: true,
		handoffNamesMcp: true,
		hostConnection:
			'Experiences MCP server added in the host, no authentication, and a WebMCP-capable browser for the page.',
	},
	r5: {
		round: 'r5',
		code: 'R5',
		title: 'Experimental qualification',
		purpose: 'Everything available, run across hosts and experiences to compare outcomes and decide what is proven.',
		siteTools: true,
		discoveryHints: true,
		handoffNamesMcp: true,
		hostConnection: 'As R4, repeated in each host under test; outcomes go into the compatibility matrix.',
	},
};

/** A round from untrusted text (a cookie, a path segment); undefined when it is none. */
export function parseRound(value: string | null | undefined): ExperimentRound | undefined {
	const text = value?.trim().toLowerCase();
	return EXPERIMENT_ROUNDS.find((round) => round === text);
}

/**
 * The query parameter that pins a round for one address (`?round=r2`): how an agent that fetches
 * a page on its own — with no cookie from the person's browser — gets the intended condition.
 * The canonical URL leaves it out, so it never becomes a second indexed page.
 */
export const ROUND_PARAM = 'round';

/** What a page renders under: the pinned round, else the default; R0 when the surface is off. */
export interface ExperimentSetting {
	round: ExperimentRound;
	pinned: boolean;
	/** What pinned it: the page's own address (`?round=`) or this browser session's cookie. */
	pinnedBy?: 'address' | 'session';
	/** False when the operator switched the experimental surface off. */
	surface: boolean;
}

/** The setting for one request: an address pin wins over a session pin, both over the default. */
export function experimentSetting(
	pins: { address?: string | null; session?: string },
	surfaceOn: boolean,
): ExperimentSetting {
	if (!surfaceOn) return { round: 'r0', pinned: false, surface: false };
	const byAddress = parseRound(pins.address);
	if (byAddress) return { round: byAddress, pinned: true, pinnedBy: 'address', surface: true };
	const bySession = parseRound(pins.session);
	if (bySession) return { round: bySession, pinned: true, pinnedBy: 'session', surface: true };
	return { round: DEFAULT_ROUND, pinned: false, surface: true };
}

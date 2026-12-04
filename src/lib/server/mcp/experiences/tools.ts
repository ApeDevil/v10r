/**
 * The experiences MCP — the tool registry of `/api/mcp/experiences`, an open (unauthenticated,
 * read-only) MCP server for portable interactive experiences. Experimental and isolated: its own
 * endpoint, identity (`v10r-experiences`), instructions, tools, `ui://v10r-experiences/…`
 * resources, rate limits and telemetry. The Pattern MCP and MCP 3D registries never see these
 * tools and this registry never sees theirs (`tools.test.ts` pins both directions).
 *
 * The tools are exposures of one contract (`#lib/experiences/product-browser-experience.ts`); the
 * website and its WebMCP site tools run the same contract, so all three agree on every state.
 *
 * - `open_product_browser {classId?, address?}` — show a state; the MCP Apps View renders it as
 *   the website does. `address` takes a v10r URL, which is how a person or an agent hands a state
 *   over from the website (or from WebMCP's `product_browser_handoff`).
 * - `find_product_class {query}` — look a class up by name.
 *
 * Every answer is complete as text (a host without MCP Apps), complete as `structuredContent`
 * (Claude Code shows the model only that), and carries the website address that reconstructs the
 * state plus a standalone picture URL. Nothing is kept between calls: the state travels in each.
 */

import type { ToolAnnotations } from '@modelcontextprotocol/server';
import { stateFromAddress } from '#lib/experiences/experience-address.ts';
import { runExperienceAction } from '#lib/experiences/experience-contract.ts';
import {
	PRODUCT_BROWSER_EXPERIENCE,
	type ProductBrowserSnapshot,
	type ProductBrowserState,
} from '#lib/experiences/product-browser-experience.ts';
import { PRODUCT_BROWSER_VIEW } from '../apps/product-browser.ts';
import { errorResult, type ToolDef, type ToolRegistry, type ToolResult, withNextActions } from '../types';

export const EXPERIENCES_MCP_INSTRUCTIONS =
	'Open, read-only access to v10r portable interactive experiences. The first is the 3D Product Browser: an illustrative heat-pump product hierarchy drawn as functional glyphs. Call open_product_browser (no arguments for the entry, classId for a class, or address with a v10r.dev product-browser URL to continue from a page someone shared) — hosts with MCP Apps show the interactive browser; every answer also carries the class list, the shareable website address and a picture link. Use find_product_class to turn a name into a classId. No sign-in, nothing is stored.';

export const OPEN_PRODUCT_BROWSER = 'open_product_browser';
export const FIND_PRODUCT_CLASS = 'find_product_class';

const TOOLS: readonly ToolDef[] = [
	{
		name: OPEN_PRODUCT_BROWSER,
		description:
			'Show the v10r 3D Product Browser (heat pumps) at one product class: what it is, its place in the hierarchy and the kinds it unfolds into, drawn as functional glyphs. No arguments opens the entry. Read-only; nothing is stored.',
		inputSchema: {
			type: 'object',
			properties: {
				classId: {
					type: 'string',
					maxLength: 160,
					description: 'Class id, e.g. "heat-pump/air-to-water/split". Empty for the entry. From find_product_class.',
				},
				address: {
					type: 'string',
					maxLength: 2048,
					description: 'Instead of classId: a v10r product-browser URL (any locale), to continue from that page.',
				},
			},
			additionalProperties: false,
		},
	},
	{
		name: FIND_PRODUCT_CLASS,
		description:
			'Find heat-pump product classes by name (e.g. "split outdoor unit", "brine") and get their classIds for open_product_browser. Read-only.',
		inputSchema: {
			type: 'object',
			properties: { query: { type: 'string', minLength: 1, maxLength: 120 } },
			required: ['query'],
			additionalProperties: false,
		},
	},
];

/** Every tool here only reads public content; none reaches outside v10r. */
const READ_ONLY: ToolAnnotations = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
};

export const EXPERIENCES_TOOL_NAMES: readonly string[] = TOOLS.map((tool) => tool.name);

/** The links every answer carries, on the deployment the request reached. */
export function stateLinks(state: ProductBrowserState, origin: string) {
	const base = origin.replace(/\/$/, '');
	const query = state.classId === '' ? '' : `?class=${encodeURIComponent(state.classId)}`;
	return {
		address: `${base}${PRODUCT_BROWSER_EXPERIENCE.snapshot(state).path}`,
		picture: `${base}/api/experiences/product-browser/picture.svg${query}`,
		state: `${base}/api/experiences/product-browser/state${query}`,
	};
}

export interface ProductBrowserAnswer extends Record<string, unknown> {
	snapshot: ProductBrowserSnapshot;
	links: ReturnType<typeof stateLinks>;
}

function openTool(args: unknown, origin: string): ToolResult {
	const input =
		typeof args === 'object' && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
	let state: ProductBrowserState = PRODUCT_BROWSER_EXPERIENCE.initialState;
	if (typeof input.address === 'string' && input.address.trim() !== '') {
		const parsed = stateFromAddress(input.address);
		if (!parsed) {
			return errorResult('That address is not a v10r product-browser page.', 'not_found', [
				{ tool: OPEN_PRODUCT_BROWSER, why: 'Open the entry and navigate from there.' },
			]);
		}
		state = parsed;
	} else if (input.classId !== undefined) {
		const outcome = runExperienceAction(PRODUCT_BROWSER_EXPERIENCE, state, 'open', { classId: input.classId });
		if (!outcome.ok) {
			return errorResult(outcome.message, outcome.refusal === 'not_found' ? 'not_found' : 'invalid_args', [
				{ tool: FIND_PRODUCT_CLASS, why: 'Look the class up by name to get its classId.' },
			]);
		}
		state = outcome.state;
	}
	const snapshot = PRODUCT_BROWSER_EXPERIENCE.snapshot(state);
	const links = stateLinks(state, origin);
	const text = [
		PRODUCT_BROWSER_EXPERIENCE.describe(snapshot),
		'',
		`Open on the website: ${links.address}`,
		`Picture: ${links.picture}`,
	].join('\n');
	const answer: ProductBrowserAnswer = { snapshot, links };
	return { content: [{ type: 'text', text }], structuredContent: answer };
}

function findTool(args: unknown, origin: string): ToolResult {
	const input =
		typeof args === 'object' && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
	const outcome = runExperienceAction(
		PRODUCT_BROWSER_EXPERIENCE,
		PRODUCT_BROWSER_EXPERIENCE.initialState,
		'find',
		input,
	);
	if (!outcome.ok) {
		return errorResult(outcome.message, 'invalid_args', [
			{ tool: FIND_PRODUCT_CLASS, args: { query: 'air-to-water' }, why: 'Send a non-empty name.' },
		]);
	}
	const matches = (outcome.answer?.matches ?? []) as { id: string; place: string; path: string }[];
	if (matches.length === 0) {
		return {
			...errorResult('No product class matches that name.', 'empty', [
				{ tool: OPEN_PRODUCT_BROWSER, why: 'Open the entry to see every top-level class.' },
			]),
			isError: false,
		};
	}
	const base = origin.replace(/\/$/, '');
	const text = withNextActions(
		matches.map((match) => `- ${match.place} — classId \`${match.id}\` — ${base}${match.path}`).join('\n'),
		[{ tool: OPEN_PRODUCT_BROWSER, args: { classId: matches[0].id }, why: 'Show the best match.' }],
	);
	return { content: [{ type: 'text', text }], structuredContent: { matches } };
}

/** The registry for one request; `origin` is the deployment it reached, so links point back at it. */
export function experiencesRegistry(origin: string): ToolRegistry {
	return {
		tools: TOOLS,
		views: [PRODUCT_BROWSER_VIEW],
		annotations: Object.fromEntries(TOOLS.map((tool) => [tool.name, READ_ONLY])),
		dispatch(name, args) {
			if (name === OPEN_PRODUCT_BROWSER) return openTool(args, origin);
			if (name === FIND_PRODUCT_CLASS) return findTool(args, origin);
			return errorResult(`Unknown tool "${name}".`, 'unknown_tool', [
				{ tool: OPEN_PRODUCT_BROWSER, why: 'The tools here are open_product_browser and find_product_class.' },
			]);
		},
	};
}

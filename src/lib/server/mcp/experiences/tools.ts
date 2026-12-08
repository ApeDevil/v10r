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
 * - `list_experiences` — the reference experiences E1–E6: what each demonstrates, its actions,
 *   the state it starts in and where it lives.
 * - `open_experience {experience?, state? | address?}` — show a state of E1–E5 in the generic
 *   experience View (the product browser keeps its own View and tool).
 * - `act_on_experience {experience?, action, input?, state? | address?}` — run one action of any
 *   experience on a state and get the next state: conversational manipulation for hosts without
 *   MCP Apps, and the server half of a handoff. Stateless: the caller carries the state.
 *
 * Every answer is complete as text (a host without MCP Apps), complete as `structuredContent`
 * (Claude Code shows the model only that), and carries the website address that reconstructs the
 * state plus a standalone picture URL. Nothing is kept between calls: the state travels in each.
 */

import type { ToolAnnotations } from '@modelcontextprotocol/server';
import { type AnyExperienceContract, addressOf, readAddress, stateQuery } from '#lib/experiences/experience-address.ts';
import { type ExperienceIssue, runExperienceAction } from '#lib/experiences/experience-contract.ts';
import {
	PRODUCT_BROWSER_EXPERIENCE,
	type ProductBrowserSnapshot,
	type ProductBrowserState,
} from '#lib/experiences/product-browser-experience.ts';
import {
	EXPERIENCE_CONTRACTS,
	REFERENCE_EXPERIENCES,
	type ReferenceExperience,
	referenceExperience,
} from '#lib/experiences/reference-experiences.ts';
import { EXPERIENCE_VIEW } from '../apps/experience.ts';
import { PRODUCT_BROWSER_VIEW } from '../apps/product-browser.ts';
import { errorResult, type ToolDef, type ToolRegistry, type ToolResult, withNextActions } from '../types';

export const EXPERIENCES_MCP_INSTRUCTIONS =
	'Open, read-only access to v10r portable interactive experiences: six reference experiences (a static image, a form, a calculator, an interactive SVG, a WebGL scene and the 3D Product Browser). Call list_experiences to see them. open_experience shows one of the first five (hosts with MCP Apps render it interactively); open_product_browser shows the product browser. act_on_experience runs an action (set parameters, submit a form, open a class) on a state you pass and returns the next state. Every answer carries the website address that reconstructs the state — pass such an address back as `address` to continue from a page someone shared. No sign-in, nothing is stored between calls.';

export const OPEN_PRODUCT_BROWSER = 'open_product_browser';
export const FIND_PRODUCT_CLASS = 'find_product_class';
export const LIST_EXPERIENCES = 'list_experiences';
export const OPEN_EXPERIENCE = 'open_experience';
export const ACT_ON_EXPERIENCE = 'act_on_experience';

/** The experiences the generic View shows; the product browser has its own. */
const GENERIC_VIEW_IDS = REFERENCE_EXPERIENCES.filter((entry) => entry.view === 'experience').map(
	(entry) => entry.contract.id,
);
const ALL_IDS = REFERENCE_EXPERIENCES.map((entry) => entry.contract.id);

const STATE_INPUT = {
	type: 'object',
	description: 'A state of the experience, as a previous answer gave it (its `state`). Not with address.',
};
const ADDRESS_INPUT = {
	type: 'string',
	maxLength: 2048,
	description: 'Instead of state: a v10r URL of the experience (any locale), e.g. from a page someone shared.',
};

const TOOLS: readonly ToolDef[] = [
	{
		name: OPEN_PRODUCT_BROWSER,
		description:
			'Use this when the user wants to open, see or explore the v10r.dev 3D Product Browser (Velociraptor; heat pumps). Shows it at one product class: what it is, its place in the hierarchy and the kinds it unfolds into, as original 3D glyph models the user can select, turn and zoom (hosts with MCP Apps render it interactively). No arguments opens the entry. Read-only; nothing is stored.',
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
	{
		name: LIST_EXPERIENCES,
		description:
			'List the v10r reference experiences (E1–E6): what each demonstrates, its actions with their inputs, its initial state and its website address. Read-only.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
	},
	{
		name: OPEN_EXPERIENCE,
		description:
			'Show a state of one of the experiences E1–E5 (static image, pipe specification form, heat flow calculator, glyph turntable SVG, lit cube WebGL). Hosts with MCP Apps render it interactively; every answer also carries the state, a description, the website address and links. Give experience alone for its initial state, plus state to show a given one, or address alone to continue from a shared URL. Read-only; nothing is stored.',
		inputSchema: {
			type: 'object',
			properties: {
				experience: {
					type: 'string',
					enum: GENERIC_VIEW_IDS,
					description: 'Which experience. May be left out when address is given.',
				},
				state: STATE_INPUT,
				address: ADDRESS_INPUT,
			},
			additionalProperties: false,
		},
	},
	{
		name: ACT_ON_EXPERIENCE,
		description:
			'Run one action of an experience on a state and get the next state, its description and its address: change a calculator parameter, fill and submit the form, turn the glyph, open a product class. Actions and their inputs are listed by list_experiences. Stateless: pass the state (or address) the previous answer gave. Read-only on the server; nothing is stored.',
		inputSchema: {
			type: 'object',
			properties: {
				experience: {
					type: 'string',
					enum: ALL_IDS,
					description: 'Which experience. May be left out when address is given.',
				},
				action: {
					type: 'string',
					minLength: 1,
					maxLength: 40,
					description: 'The action name, e.g. "set", "submit", "open", "view".',
				},
				input: {
					type: 'object',
					description: "The action's input, as its schema in list_experiences says. Omit for none.",
				},
				state: STATE_INPUT,
				address: ADDRESS_INPUT,
			},
			required: ['action'],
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
export function stateLinks<S>(contract: AnyExperienceContract, state: S, origin: string) {
	const base = origin.replace(/\/$/, '');
	const query = stateQuery(contract, state);
	const entry = referenceExperience(contract.id);
	return {
		address: addressOf(contract, state, base),
		state: `${base}/api/experiences/${contract.id}/state${query}`,
		...(entry?.picture ? { picture: `${base}/api/experiences/${contract.id}/picture.svg${query}` } : {}),
	};
}

export interface ProductBrowserAnswer extends Record<string, unknown> {
	snapshot: ProductBrowserSnapshot;
	links: ReturnType<typeof stateLinks>;
}

const plainObject = (value: unknown): Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const issueText = (issues: readonly ExperienceIssue[]) => issues.map((issue) => issue.message).join(' ');

type Resolved =
	| { ok: true; entry: ReferenceExperience; state: unknown }
	| { ok: false; message: string; issues?: readonly ExperienceIssue[] };

/**
 * Which experience and state a call means, from `experience`, `state` and `address`. Ambiguity is
 * refused, never guessed: state and address together, or an address of another experience than
 * the one named.
 */
function resolveTarget(input: Record<string, unknown>, allowed: readonly string[]): Resolved {
	const named = input.experience;
	if (named !== undefined && (typeof named !== 'string' || !allowed.includes(named))) {
		return { ok: false, message: `experience must be one of: ${allowed.join(', ')}.` };
	}
	if (input.state !== undefined && input.address !== undefined) {
		return { ok: false, message: 'Give state or address, not both: they could name different states.' };
	}
	if (typeof input.address === 'string' && input.address.trim() !== '') {
		const reading = readAddress(EXPERIENCE_CONTRACTS, input.address);
		if (!reading.contract || reading.state === undefined) {
			return { ok: false, message: issueText(reading.issues), issues: reading.issues };
		}
		if (named !== undefined && named !== reading.contract.id) {
			return {
				ok: false,
				message: `The address belongs to "${reading.contract.id}", not to "${named}". Leave experience out, or pass the matching one.`,
			};
		}
		if (!allowed.includes(reading.contract.id)) {
			return { ok: false, message: `"${reading.contract.id}" is not available through this tool.` };
		}
		const entry = referenceExperience(reading.contract.id) as ReferenceExperience;
		// A lenient read (a form with one wrong value) still says what it could not use.
		if (reading.issues.length > 0) return { ok: false, message: issueText(reading.issues), issues: reading.issues };
		return { ok: true, entry, state: reading.state };
	}
	if (named === undefined) return { ok: false, message: 'Name the experience, or give an address of one.' };
	const entry = referenceExperience(named) as ReferenceExperience;
	if (input.state === undefined) return { ok: true, entry, state: entry.contract.initialState };
	const state = entry.contract.parseState(input.state);
	if (state === undefined) {
		const issues =
			'readState' in entry.contract
				? (entry.contract as { readState(value: unknown): { issues: ExperienceIssue[] } }).readState(input.state).issues
				: [{ field: 'state', message: 'That is not a state of this experience.' }];
		return { ok: false, message: issueText(issues), issues };
	}
	return { ok: true, entry, state };
}

function experienceAnswer(
	entry: ReferenceExperience,
	state: unknown,
	origin: string,
	extra: Record<string, unknown> = {},
) {
	const { contract } = entry;
	const snapshot = contract.snapshot(state);
	const links = stateLinks(contract, state, origin);
	const text = [
		contract.describe(snapshot),
		'',
		`Open on the website: ${links.address}`,
		...('picture' in links ? [`Picture: ${links.picture}`] : []),
		...(extra.answer !== undefined ? ['', `Answer: ${JSON.stringify(extra.answer)}`] : []),
	].join('\n');
	const structured = {
		experience: { id: contract.id, code: entry.code, title: contract.title, rendering: entry.rendering },
		state,
		snapshot,
		links,
		actions: contract.actions.map((action: { name: string }) => action.name),
		...extra,
	};
	return { content: [{ type: 'text' as const, text }], structuredContent: structured };
}

function listTool(origin: string): ToolResult {
	const experiences = REFERENCE_EXPERIENCES.map((entry) => ({
		code: entry.code,
		id: entry.contract.id,
		title: entry.contract.title,
		summary: entry.contract.summary,
		demonstrates: entry.demonstrates,
		rendering: entry.rendering,
		openWith: entry.view === 'experience' ? OPEN_EXPERIENCE : OPEN_PRODUCT_BROWSER,
		initialState: entry.contract.initialState,
		address: stateLinks(entry.contract, entry.contract.initialState, origin).address,
		actions: entry.contract.actions.map(
			(action: { name: string; description: string; inputSchema: unknown; readOnly: boolean }) => ({
				name: action.name,
				description: action.description,
				readOnly: action.readOnly,
				inputSchema: action.inputSchema,
			}),
		),
	}));
	const text = experiences
		.map(
			(entry) =>
				`- **${entry.code} ${entry.title}** (\`${entry.id}\`): ${entry.demonstrates} Actions: ${entry.actions.map((action) => action.name).join(', ')}. ${entry.address}`,
		)
		.join('\n');
	return { content: [{ type: 'text', text }], structuredContent: { experiences } };
}

function openExperienceTool(args: unknown, origin: string): ToolResult {
	const input = plainObject(args);
	if (input.experience === 'product-browser') {
		return errorResult('The product browser has its own tool and View.', 'invalid_args', [
			{ tool: OPEN_PRODUCT_BROWSER, why: 'Open the product browser with its own tool.' },
		]);
	}
	const target = resolveTarget(input, GENERIC_VIEW_IDS);
	if (!target.ok) {
		return errorResult(target.message, 'invalid_args', [
			{ tool: LIST_EXPERIENCES, why: 'See the experiences and their states.' },
		]);
	}
	return experienceAnswer(target.entry, target.state, origin);
}

function actTool(args: unknown, origin: string): ToolResult {
	const input = plainObject(args);
	if (typeof input.action !== 'string' || input.action.trim() === '') {
		return errorResult("action must name one of the experience's actions.", 'invalid_args', [
			{ tool: LIST_EXPERIENCES, why: "See each experience's actions." },
		]);
	}
	const target = resolveTarget(input, ALL_IDS);
	if (!target.ok) {
		return errorResult(target.message, 'invalid_args', [
			{ tool: LIST_EXPERIENCES, why: 'See the experiences and their states.' },
		]);
	}
	if (
		input.input !== undefined &&
		(typeof input.input !== 'object' || input.input === null || Array.isArray(input.input))
	) {
		return errorResult('input must be an object.', 'invalid_args', [
			{ tool: LIST_EXPERIENCES, why: "See the action's input schema." },
		]);
	}
	const { contract } = target.entry;
	const outcome = runExperienceAction(contract, target.state, input.action, input.input ?? {});
	if (!outcome.ok) {
		const result = errorResult(outcome.message, outcome.refusal === 'not_found' ? 'not_found' : 'invalid_args', [
			{ tool: LIST_EXPERIENCES, why: 'See the actions and their inputs.' },
		]);
		return {
			...result,
			structuredContent: { refusal: outcome.refusal, message: outcome.message, issues: outcome.issues ?? [] },
		};
	}
	return experienceAnswer(target.entry, outcome.state, origin, outcome.answer ? { answer: outcome.answer } : {});
}

function openTool(args: unknown, origin: string): ToolResult {
	const input =
		typeof args === 'object' && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
	let state: ProductBrowserState = PRODUCT_BROWSER_EXPERIENCE.initialState;
	if (input.address !== undefined && input.classId !== undefined) {
		return errorResult('Give classId or address, not both: they could name different classes.', 'invalid_args', [
			{ tool: OPEN_PRODUCT_BROWSER, why: 'Call again with one of them.' },
		]);
	}
	if (typeof input.address === 'string' && input.address.trim() !== '') {
		const reading = readAddress([PRODUCT_BROWSER_EXPERIENCE], input.address);
		if (reading.state === undefined) {
			return errorResult(`That address is not a v10r product-browser page. ${issueText(reading.issues)}`, 'not_found', [
				{ tool: OPEN_PRODUCT_BROWSER, why: 'Open the entry and navigate from there.' },
			]);
		}
		state = reading.state as ProductBrowserState;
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
	const links = stateLinks(PRODUCT_BROWSER_EXPERIENCE, state, origin);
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
		views: [PRODUCT_BROWSER_VIEW, EXPERIENCE_VIEW],
		annotations: Object.fromEntries(TOOLS.map((tool) => [tool.name, READ_ONLY])),
		// Open by design (see the route): every tool says so, so a host calls it without a sign-in.
		securitySchemes: [{ type: 'noauth' }],
		dispatch(name, args) {
			if (name === OPEN_PRODUCT_BROWSER) return openTool(args, origin);
			if (name === FIND_PRODUCT_CLASS) return findTool(args, origin);
			if (name === LIST_EXPERIENCES) return listTool(origin);
			if (name === OPEN_EXPERIENCE) return openExperienceTool(args, origin);
			if (name === ACT_ON_EXPERIENCE) return actTool(args, origin);
			return errorResult(`Unknown tool "${name}".`, 'unknown_tool', [
				{ tool: LIST_EXPERIENCES, why: `The tools here are ${EXPERIENCES_TOOL_NAMES.join(', ')}.` },
			]);
		},
	};
}

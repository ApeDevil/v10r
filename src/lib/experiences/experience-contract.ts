/**
 * A portable experience, as data and pure functions: what it is about, what state it is in, what
 * can be done to it, and what each state looks like to someone who cannot see it. Nothing here
 * knows a website, a framework, an MCP server or an AI host; those are exposures, and each one
 * adapts this contract instead of restating it.
 *
 * | Concern      | Lives in                                                                  |
 * |--------------|---------------------------------------------------------------------------|
 * | Semantics    | the domain the contract is written over (a taxonomy, a glyph library)     |
 * | State        | `S`: small, serialisable, the whole of what is selected                   |
 * | Actions      | `actions`: name, description, JSON Schema input, read-only or not         |
 * | Logic        | each action's `apply`: (state, input) → a new state or a refusal          |
 * | Presentation | `snapshot(state)`: what the state shows, as data any renderer can draw    |
 * | Rendering    | the exposure: SVG on the site, WebGL, an MCP Apps View, plain text        |
 * | Exposure     | `experience-address.ts` (URLs), WebMCP site tools, the experiences MCP    |
 *
 * The state is reconstructed, never transferred as a picture: every exposure that holds the same
 * state draws the same thing, so a handoff only has to carry the state (see `addressOf`).
 */

/** One JSON Schema object, as it is advertised to agents. Kept loose: exposures pass it through. */
export type JsonSchemaObject = Readonly<Record<string, unknown>>;

/** Why an action did not change the state. A closed list, so every exposure can answer it. */
export type ExperienceRefusal = 'invalid_input' | 'not_found' | 'at_root';

export type ExperienceOutcome<S> =
	/** `answer`: what a read-only query found, beside the (unchanged) state. */
	| { ok: true; state: S; answer?: Readonly<Record<string, unknown>> }
	| { ok: false; refusal: ExperienceRefusal; message: string };

export interface ExperienceAction<S> {
	/** Stable, snake_case: the tool name exposures derive theirs from. */
	name: string;
	/** One or two sentences an agent reads to decide whether to call it. */
	description: string;
	/** JSON Schema of the input, `additionalProperties: false`. */
	inputSchema: JsonSchemaObject;
	/** True when the action only reads; false when it moves the experience to another state. */
	readOnly: boolean;
	apply(state: S, input: Record<string, unknown>): ExperienceOutcome<S>;
}

export interface ExperienceContract<S, Snapshot> {
	/** Stable id, kebab-case: the experience's name in addresses and tool names. */
	id: string;
	title: string;
	/** What the experience represents, for a reader who has never seen it. */
	summary: string;
	/** Bumped when a state of an older version would mean something else. */
	version: number;
	initialState: S;
	/** JSON Schema of the state: what a handoff carries. */
	stateSchema: JsonSchemaObject;
	/** The state, if `value` is one this version understands; else undefined. */
	parseState(value: unknown): S | undefined;
	actions: readonly ExperienceAction<S>[];
	snapshot(state: S): Snapshot;
	/** The snapshot as short markdown, for a reader with no renderer at all. */
	describe(snapshot: Snapshot): string;
}

/** Inputs arrive from agents: anything that is not a plain object is treated as no input. */
export function inputObject(input: unknown): Record<string, unknown> {
	return typeof input === 'object' && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

/** Run one named action. An unknown name is a refusal, never a throw. */
export function runExperienceAction<S, Snapshot>(
	contract: ExperienceContract<S, Snapshot>,
	state: S,
	name: string,
	input: unknown,
): ExperienceOutcome<S> {
	const action = contract.actions.find((candidate) => candidate.name === name);
	if (!action) return { ok: false, refusal: 'invalid_input', message: `No action "${name}" in ${contract.id}.` };
	return action.apply(state, inputObject(input));
}

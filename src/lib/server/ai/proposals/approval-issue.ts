/**
 * Approval requests are ISSUED by server code, never recognised by their shape (finding A-1).
 *
 * Before Stage 8A any tool output whose top level read `{ requiresApproval: true, … }` became a
 * proposal: a tool that relays a peer's JSON, or a fixture, could mint a card the user might
 * approve. Now a gated tool issues its request through `issueApprovalRequest`, which freezes the
 * object and records, in a module-private WeakMap, the server-side facts it was issued under: the
 * tool, the tool call, the acting user and the approval policy. `approval-boundary.ts` accepts an
 * output only when it is such an issued object AND those facts agree with the step that carries
 * it. An imitation (same shape, same fields, even the same values) is not in the map.
 *
 * Identity is enough because the AI SDK hands the very object `execute` returned to
 * `onStepFinish` and `stopWhen` (verified in `approval-boundary.test.ts`). Nothing serialised
 * (history, a replay, a peer result) is ever an issued request.
 *
 * Identity alone is not authorization: issuing only says which server code asked. Whether the
 * request may become a proposal is the policy check in `approval-boundary.ts`, and the action
 * itself still runs only through the approve route after a recorded human decision.
 */

/** Which approval door the request belongs to. */
export type ApprovalPolicy = 'desk' | 'plan' | 'external';

/** The server-side facts an approval request was issued under. */
export interface ApprovalIssue {
	readonly policy: ApprovalPolicy;
	/** The tool whose `execute` issued it. */
	readonly toolName: string;
	/** The AI SDK tool call it answers. */
	readonly toolCallId: string;
	/** The user the tool was built for (the turn's actor). */
	readonly actorId: string;
}

const ISSUED = new WeakMap<object, ApprovalIssue>();

/** Issue an approval request: freeze it (deeply) and record what it was issued under. */
export function issueApprovalRequest<T extends { requiresApproval: true }>(
	request: T,
	issue: ApprovalIssue,
): Readonly<T> {
	const issued = deepFreeze({ ...request });
	ISSUED.set(issued, Object.freeze({ ...issue }));
	return issued;
}

/** Frozen all the way down: a plan's steps cannot change after the request was issued. */
function deepFreeze<T>(value: T): T {
	if (value && typeof value === 'object' && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const child of Object.values(value)) deepFreeze(child);
	}
	return value;
}

/** The facts an output was issued under, or undefined when server code never issued it. */
export function issueOf(output: unknown): ApprovalIssue | undefined {
	return typeof output === 'object' && output !== null ? ISSUED.get(output) : undefined;
}

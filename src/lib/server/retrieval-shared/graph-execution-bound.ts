/**
 * graph-execution-bound — the verdict on release condition row 42: does the graph server END a
 * statement at the `maxExecutionTime` the application sends with it (`graph/index.ts`)? Only a
 * server-side end bounds a late graph write: the client's abort ends the HTTP request, not the
 * transaction (R-1), so "lease end + settle margin" holds only when the server terminates the
 * statement within the margin (`GRAPH_WRITE_SETTLE_MS`).
 *
 * Observed on a real Neo4j 2026.10.2 Query API (recorded in `release-checklist.md` row 42):
 *   - the field is whole seconds; a positive value replaces `db.transaction.timeout` for that
 *     transaction, longer or shorter; 0, a negative number or a fraction below 1 means "no bound";
 *   - the server terminates the statement and rolls a write back (a statement that already
 *     streamed answers 202 with the error, one that had not answers 400);
 *   - termination lands within the bound plus the transaction monitor's check interval;
 *   - an unknown request field is refused (400 `Neo.ClientError.Request.Invalid`).
 *
 * The probe is read-only and cheap: `apoc.util.sleep` holds a thread without using CPU and honors
 * termination. Three-valued, and `unknown` is never a pass. Dependency-free, like
 * `graph-write-config.ts`: the operator check script imports it too.
 */
import { GRAPH_WRITE_SETTLE_MS } from './graph-write-config';

/** The probe's statements and limits (send each with `accessMode: Read`). */
export const EXECUTION_BOUND_PROBE = {
	/** Must be accepted with the field set: a server that refuses the field fails. */
	recognition: 'RETURN 1 AS probe',
	/** Must be ENDED by the server: it would otherwise sleep `sleepMs`. */
	termination: 'CALL apoc.util.sleep($sleepMs) RETURN 1 AS probe',
	boundSeconds: 2,
	sleepMs: 10_000,
	/** The server must have ended the sleep before this: the bound plus generous monitor slack. */
	endedWithinMs: 8_000,
} as const;

/** What one probe request observed: the HTTP status, the first error code, the wall time. */
export interface ProbeObservation {
	status: number;
	code?: string;
	elapsedMs: number;
}

export type ExecutionBoundVerdict =
	| { verdict: 'pass'; endedAfterMs: number; settleMs: number }
	| { verdict: 'fail'; reason: 'field_refused' | 'not_enforced'; observed?: ProbeObservation; settleMs: number }
	| {
			verdict: 'unknown';
			reason: 'recognition_unclear' | 'probe_unavailable' | 'termination_unclear';
			observed?: ProbeObservation;
			settleMs: number;
	  };

const TIMED_OUT = 'Neo.ClientError.Transaction.TransactionTimedOut';

export function judgeExecutionBound(
	recognition: ProbeObservation,
	termination: ProbeObservation | null,
	settleMs: number = GRAPH_WRITE_SETTLE_MS,
): ExecutionBoundVerdict {
	if (recognition.code === 'Neo.ClientError.Request.Invalid') {
		return { verdict: 'fail', reason: 'field_refused', observed: recognition, settleMs };
	}
	if (recognition.status < 200 || recognition.status >= 300 || recognition.code) {
		return { verdict: 'unknown', reason: 'recognition_unclear', observed: recognition, settleMs };
	}
	if (!termination) return { verdict: 'unknown', reason: 'termination_unclear', settleMs };
	if (termination.code?.startsWith('Neo.ClientError.Procedure.ProcedureNotFound')) {
		return { verdict: 'unknown', reason: 'probe_unavailable', observed: termination, settleMs };
	}
	if (termination.code?.startsWith(TIMED_OUT)) {
		if (termination.elapsedMs < EXECUTION_BOUND_PROBE.endedWithinMs && termination.elapsedMs < settleMs) {
			return { verdict: 'pass', endedAfterMs: termination.elapsedMs, settleMs };
		}
		return { verdict: 'unknown', reason: 'termination_unclear', observed: termination, settleMs };
	}
	// The sleep ran to its end (or long past the bound): the server ignored the field.
	if (
		!termination.code &&
		termination.status >= 200 &&
		termination.status < 300 &&
		termination.elapsedMs >= EXECUTION_BOUND_PROBE.sleepMs
	) {
		return { verdict: 'fail', reason: 'not_enforced', observed: termination, settleMs };
	}
	return { verdict: 'unknown', reason: 'termination_unclear', observed: termination, settleMs };
}

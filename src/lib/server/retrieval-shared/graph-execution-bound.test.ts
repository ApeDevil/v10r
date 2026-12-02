import { describe, expect, it } from 'vitest';
import { EXECUTION_BOUND_PROBE, judgeExecutionBound } from './graph-execution-bound';

const accepted = { status: 202, elapsedMs: 40 };
const ended = (elapsedMs: number, status = 400) => ({
	status,
	code: 'Neo.ClientError.Transaction.TransactionTimedOutClientConfiguration',
	elapsedMs,
});

describe('judgeExecutionBound (release condition row 42)', () => {
	it('passes only when the server ends the sleep near the bound', () => {
		expect(judgeExecutionBound(accepted, ended(2_600))).toMatchObject({ verdict: 'pass', endedAfterMs: 2_600 });
		expect(judgeExecutionBound(accepted, ended(3_900, 202)).verdict).toBe('pass');
	});

	it('fails when the server refuses the field: never a silent fallback to no bound', () => {
		const refused = { status: 400, code: 'Neo.ClientError.Request.Invalid', elapsedMs: 30 };
		expect(judgeExecutionBound(refused, null)).toMatchObject({ verdict: 'fail', reason: 'field_refused' });
	});

	it('fails when the sleep ran to its end: the field was ignored', () => {
		const ran = { status: 202, elapsedMs: EXECUTION_BOUND_PROBE.sleepMs + 50 };
		expect(judgeExecutionBound(accepted, ran)).toMatchObject({ verdict: 'fail', reason: 'not_enforced' });
	});

	it('is unknown, never a pass, when the probe cannot tell', () => {
		const noApoc = { status: 400, code: 'Neo.ClientError.Procedure.ProcedureNotFound', elapsedMs: 20 };
		expect(judgeExecutionBound(accepted, noApoc)).toMatchObject({ verdict: 'unknown', reason: 'probe_unavailable' });
		expect(judgeExecutionBound(accepted, null).verdict).toBe('unknown');
		expect(judgeExecutionBound(accepted, ended(9_500)).verdict).toBe('unknown');
		expect(judgeExecutionBound(accepted, { status: 0, elapsedMs: 15_000 }).verdict).toBe('unknown');
		const auth = { status: 401, code: 'Neo.ClientError.Security.Unauthorized', elapsedMs: 10 };
		expect(judgeExecutionBound(auth, null)).toMatchObject({ verdict: 'unknown', reason: 'recognition_unclear' });
	});

	it('never passes an end later than the settle margin', () => {
		expect(judgeExecutionBound(accepted, ended(2_600), 2_000).verdict).toBe('unknown');
	});
});

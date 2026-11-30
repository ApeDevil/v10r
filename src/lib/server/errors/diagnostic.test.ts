/**
 * Safe diagnostics (POE Slice 8, release blocker row 26). A credential-like sentinel planted in
 * every place an external error carries data — message, headers, body, URL, request values, code,
 * nested and cyclic causes, a non-Error object — never reaches the diagnostic, its log line or its
 * stack frames. Each case first shows the raw error DOES carry it (what `console.error(label, err)`
 * used to print), so a pass is never vacuous.
 */
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DbError } from '#lib/server/db/errors.ts';
import { describeFailure, errorDiagnostic, formatDiagnostic, stackFrames } from './index.ts';

const SENTINEL = 'SENTINEL-ghp-0c3e9a7d';

function external(): Error {
	const inner = new Error(`inner ${SENTINEL}`);
	const middle = new TypeError(`middle ${SENTINEL}`, { cause: inner });
	return Object.assign(new Error(`outer ${SENTINEL}\n    at fake (${SENTINEL}:1:1)`, { cause: middle }), {
		name: 'Error',
		statusCode: 401,
		code: `sk_${SENTINEL}`,
		url: `https://api.example/v1?key=${SENTINEL}`,
		requestBodyValues: { key: SENTINEL },
		responseHeaders: { authorization: `Bearer ${SENTINEL}` },
		responseBody: SENTINEL,
	});
}

describe('errorDiagnostic', () => {
	it('the raw error carries the sentinel everywhere (the old log line printed it)', () => {
		expect(inspect(external(), { depth: 5 })).toContain(SENTINEL);
	});

	it('keeps type, status and cause types; drops message, headers, body, URL and a foreign code', () => {
		const error = external();
		const diagnostic = errorDiagnostic(error);
		expect(diagnostic).toEqual({ type: 'Error', status: 401, causes: ['TypeError', 'Error'] });
		expect(JSON.stringify(diagnostic)).not.toContain(SENTINEL);
		expect(describeFailure(error, { requestId: 'req-1', provider: 'google' })).toBe(
			'requestId=req-1 provider=google type=Error status=401 causes=TypeError>Error',
		);
	});

	it('an unknown error name is reported as Error, never verbatim', () => {
		const named = Object.assign(new Error('x'), { name: SENTINEL });
		expect(errorDiagnostic(named).type).toBe('Error');
	});

	it('our own errors keep kind and a closed-shape code; a driver SQLSTATE and errno pass', () => {
		expect(errorDiagnostic(new DbError('constraint', `dup ${SENTINEL}`, '23505'))).toEqual({
			type: 'DbError',
			kind: 'constraint',
			code: '23505',
			status: 409,
		});
		expect(errorDiagnostic(Object.assign(new Error(SENTINEL), { code: 'ECONNRESET' })).code).toBe('ECONNRESET');
	});

	it('non-Error values and cyclic causes are safe', () => {
		expect(errorDiagnostic({ message: SENTINEL, headers: { a: SENTINEL } })).toEqual({ type: 'error-like' });
		expect(errorDiagnostic(SENTINEL)).toEqual({ type: 'non-error' });
		const a = new Error(SENTINEL);
		const b = new Error(SENTINEL, { cause: a });
		Object.assign(a, { cause: b });
		expect(errorDiagnostic(a).causes).toEqual(['Error']);
	});

	it('a context value that is not a plain identifier is written as ?', () => {
		expect(formatDiagnostic({ type: 'Error' }, { peer: `x ${SENTINEL}`, attempt: 2, retry: true })).toBe(
			'peer=? attempt=2 retry=true type=Error',
		);
	});
});

describe('stackFrames', () => {
	it('keeps the frames and cuts the multi-line header, fake frames in the message included', () => {
		const error = external();
		const frames = stackFrames(error);
		expect(frames).toMatch(/^\s+at /);
		expect(frames).not.toContain(SENTINEL);
	});

	it('returns nothing for a non-error', () => {
		expect(stackFrames(SENTINEL)).toBeUndefined();
	});
});

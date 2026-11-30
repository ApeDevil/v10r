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
import { describeFailure, errorDiagnostic, formatDiagnostic, ServerError, stackFrames } from './index.ts';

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

/**
 * Stage 8A: a permitted FIELD is not a safe VALUE. Each sentinel below has the exact shape the
 * Slice 8 rules accepted (an upper-case "constant", a 5-character "SQLSTATE", a word-character
 * "identifier", a frame-shaped line, a `kind`), so it would have been logged verbatim.
 */
describe('adversarial values in accepted shapes', () => {
	const fromDriver = (code: string) => Object.assign(new Error(SENTINEL), { name: 'NeonDbError', code });

	it('a foreign code shaped like one of our constants is dropped', () => {
		const err = Object.assign(new Error('x'), { code: 'SECRETTOKENVALUEABC' });
		expect(errorDiagnostic(err).code).toBeUndefined();
	});

	it('a SQLSTATE is reported only from a driver error, and only of a real class', () => {
		expect(errorDiagnostic(fromDriver('28P01')).code).toBe('28P01');
		expect(errorDiagnostic(fromDriver('ZQ9X1')).code).toBeUndefined();
		expect(errorDiagnostic(Object.assign(new Error('x'), { code: '28P01' })).code).toBeUndefined();
	});

	it('an HTTP-status-shaped code on a foreign error is not a code (the status field carries it)', () => {
		expect(errorDiagnostic(Object.assign(new Error('x'), { code: '401' })).code).toBeUndefined();
	});

	it('a kind that is not one of our literals is dropped, even on our own class', () => {
		const forged = new ServerError(`sk-proj-${SENTINEL}`, 'x');
		expect(errorDiagnostic(forged).kind).toBeUndefined();
	});

	it('toJSON carries the diagnostic, never the message', () => {
		const err = new DbError('constraint', `dup key ${SENTINEL}`, '23505');
		expect(JSON.stringify({ err })).not.toContain(SENTINEL);
		expect(JSON.parse(JSON.stringify(err))).toEqual({
			type: 'DbError',
			kind: 'constraint',
			code: '23505',
			status: 409,
		});
	});

	it('context values shaped like identifiers but holding a credential, a URL or a secret run are ?', () => {
		const line = formatDiagnostic(
			{ type: 'Error' },
			{
				provider: 'sk-proj-abcdefghijklmnopqrstu',
				token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
				peer: 'https://user@host/x',
				opaque: 'Q2hhbmdlTWVQbGVhc2VJQW1BU2VjcmV0S2V5VmFsdWU',
				requestId: '0b6f4c1e-8a2d-4f5b-9c3e-7d1a2b3c4d5e',
				documentId: 'doc_a1b2c3d4',
				'bad key=': 'x',
			},
		);
		expect(line).toBe(
			'provider=? token=? peer=? opaque=? requestId=0b6f4c1e-8a2d-4f5b-9c3e-7d1a2b3c4d5e documentId=doc_a1b2c3d4 type=Error',
		);
	});
});

describe('stack frames are trusted code locations', () => {
	const root = process.cwd();
	function withStack(lines: string[]): Error {
		const err = new Error('boom');
		err.stack = ['Error: boom', ...lines].join('\n');
		return err;
	}

	it('keeps frames into the app and the runtime, written relative to the root', () => {
		const frames = stackFrames(
			withStack([`    at handle (${root}/src/hooks.server.ts:10:5)`, '    at process (node:internal/process:1:1)']),
		);
		expect(frames).toBe('    at handle (src/hooks.server.ts:10:5)\n    at process (node:internal/process:1:1)');
		expect(frames).not.toContain(root);
	});

	it('drops frame-shaped lines outside the app, with a secret path or a secret name', () => {
		const frames = stackFrames(
			withStack([
				`    at fake (${SENTINEL}:1:1)`,
				'    at x (/elsewhere/lib.js:1:1)',
				`    at y (${root}/ghp_abcdefghijklmnopqrstuvwxyz0123.js:1:1)`,
				`    at sk-proj-abcdefghijklmnopqrstu (${root}/src/a.ts:1:1)`,
				`    at y (https://evil.example/${SENTINEL}.js:1:1)`,
				`    at keep (${root}/src/b.ts:2:3)`,
			]),
		);
		expect(frames).toBe('    at keep (src/b.ts:2:3)');
	});

	it('a stack rebuilt from a cause’s message keeps none of the message', () => {
		const err = new Error('outer');
		err.stack = `Error: outer\nCaused by: ${SENTINEL}\n    at ${SENTINEL} (${root}/src/c.ts:1:1)`;
		expect(stackFrames(err) ?? '').not.toContain(SENTINEL);
	});
});

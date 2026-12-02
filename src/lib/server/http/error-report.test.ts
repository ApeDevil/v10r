import type { RequestEvent } from '@sveltejs/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportServerError } from './error-report';

const event = (routeId: string | null, pathname = '/x') =>
	({
		route: { id: routeId },
		url: new URL(`https://v10r.test${pathname}`),
		locals: { requestId: 'req-1' },
	}) as unknown as RequestEvent;

describe('reportServerError', () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	afterEach(() => log.mockClear());

	it('logs an unexpected error once, under the id it returns: its type and frames, never its text', () => {
		const sentinel = 'SENTINEL-sk-report-91c2';
		const error = new Error(`provider said: invalid key ${sentinel}`, { cause: new Error(sentinel) });
		const result = reportServerError({ kind: 'unknown', error, event: event('/blog') });
		expect(result).toEqual({ errorId: expect.any(String) });
		expect(log).toHaveBeenCalledOnce();
		const raw = String(log.mock.calls[0]?.[0]);
		expect(raw).not.toContain(sentinel);
		const line = JSON.parse(raw);
		expect(line).toMatchObject({
			status: 500,
			requestId: 'req-1',
			route: '/blog',
			error: { type: 'Error', causes: ['Error'] },
		});
		expect(line.stack).toMatch(/^\s+at /);
		expect(line.errorId).toBe((result as { errorId: string }).errorId);
	});

	// SvelteKit 3 started sending these here; they are intended responses, not faults.
	it('leaves an app error thrown with error() to its own body, unlogged', () => {
		expect(
			reportServerError({ kind: 'app', error: { status: 403, message: 'Forbidden' }, event: event('/admin') }),
		).toBeUndefined();
		expect(log).not.toHaveBeenCalled();
	});

	it('leaves validation errors to the default response, unlogged', () => {
		expect(
			reportServerError({
				kind: 'validation',
				error: { status: 400, message: 'Bad Request' },
				issues: [],
				event: event('/api/x'),
			}),
		).toBeUndefined();
		expect(log).not.toHaveBeenCalled();
	});

	it('answers an unmatched route with "Page not found" and no id', () => {
		expect(
			reportServerError({ kind: 'framework', error: { status: 404, message: 'Not Found' }, event: event(null) }),
		).toEqual({ message: 'Page not found' });
		expect(log).not.toHaveBeenCalled();
	});

	it('logs any other framework error, as before', () => {
		const result = reportServerError({
			kind: 'framework',
			error: { status: 405, message: 'Method Not Allowed' },
			event: event('/api/x'),
		});
		expect(result).toEqual({ errorId: expect.any(String) });
		expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({ status: 405, message: 'Method Not Allowed' });
	});
});

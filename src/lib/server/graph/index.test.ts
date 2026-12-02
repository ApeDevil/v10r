import { afterEach, describe, expect, it, vi } from 'vitest';

process.env.NEO4J_URI = 'neo4j+s://graph.invalid';
process.env.NEO4J_USERNAME = 'user';
process.env.NEO4J_PASSWORD = 'secret';
const { cypher, serverExecutionBoundSeconds } = await import('./index');

const reply = (status: number, body: unknown) =>
	vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.restoreAllMocks());

describe('serverExecutionBoundSeconds (row 42)', () => {
	it('rounds up to whole seconds and never below 1: 0 or a fraction would mean no bound', () => {
		expect(serverExecutionBoundSeconds(30_000)).toBe(30);
		expect(serverExecutionBoundSeconds(1_001)).toBe(2);
		expect(serverExecutionBoundSeconds(250)).toBe(1);
	});

	it('refuses a statement with no time left instead of sending it unbounded', () => {
		expect(() => serverExecutionBoundSeconds(0)).toThrow();
		expect(() => serverExecutionBoundSeconds(-5)).toThrow();
		expect(() => serverExecutionBoundSeconds(Number.NaN)).toThrow();
	});
});

describe('cypher sends the server-side bound', () => {
	it('puts maxExecutionTime in every request body', async () => {
		const fetchSpy = reply(202, { data: { fields: ['x'], values: [[1]] } });
		await cypher('RETURN 1 AS x', undefined, { timeoutMs: 4_500 });
		const body = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
		expect(body).toEqual({ statement: 'RETURN 1 AS x', maxExecutionTime: 5 });
	});

	it('reads a server-ended statement as an answered timeout, from a 202 or a 400', async () => {
		const timedOut = {
			errors: [{ code: 'Neo.ClientError.Transaction.TransactionTimedOutClientConfiguration', message: 'x' }],
		};
		reply(202, { data: { fields: [], values: [] }, ...timedOut });
		await expect(cypher('RETURN 1')).rejects.toMatchObject({ kind: 'timeout', answered: true });
		vi.restoreAllMocks();
		reply(400, timedOut);
		await expect(cypher('RETURN 1')).rejects.toMatchObject({ kind: 'timeout', answered: true });
	});

	it('fails closed when the server refuses the field: it is never resent without it', async () => {
		const fetchSpy = reply(400, { errors: [{ code: 'Neo.ClientError.Request.Invalid', message: 'Bad Request' }] });
		await expect(cypher('RETURN 1')).rejects.toMatchObject({ answered: true });
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});
});

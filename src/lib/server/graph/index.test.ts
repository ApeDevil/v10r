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

describe('cypher separates a lost answer from an empty or malformed one', () => {
	const interrupted = (reason: Error) =>
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(
				new ReadableStream({
					start(controller) {
						controller.enqueue(new TextEncoder().encode('{"data":{"fields":["x"],'));
						controller.error(reason);
					},
				}),
				{ status: 202 },
			),
		);

	it('a body cut off after the headers leaves the outcome unknown', async () => {
		interrupted(new TypeError('terminated'));
		await expect(cypher('CREATE (n)')).rejects.toMatchObject({ kind: 'unavailable', answered: false });
		vi.restoreAllMocks();
		interrupted(new DOMException('signal timed out', 'TimeoutError'));
		await expect(cypher('CREATE (n)')).rejects.toMatchObject({ kind: 'timeout', answered: false });
	});

	it('a complete body that is not JSON is malformed, and a write without data is empty', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>', { status: 200 }));
		await expect(cypher('RETURN 1')).rejects.toMatchObject({ kind: 'malformed' });
		vi.restoreAllMocks();
		reply(202, {});
		expect(await cypher('CREATE (n)')).toEqual([]);
	});

	it('maps columnar rows to records and never puts the credentials in an error', async () => {
		reply(202, {
			data: {
				fields: ['name', 'hops'],
				values: [
					['a', 1],
					['b', 2],
				],
			},
		});
		expect(await cypher('MATCH (n) RETURN n')).toEqual([
			{ name: 'a', hops: 1 },
			{ name: 'b', hops: 2 },
		]);
		vi.restoreAllMocks();
		vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('connect user:secret@graph.invalid'));
		const failure = await cypher('RETURN 1').catch((err: Error) => err);
		expect(failure).toMatchObject({ kind: 'unavailable', answered: false });
		expect((failure as Error).message).not.toContain('secret');
	});
});

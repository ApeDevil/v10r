/**
 * Row 42 on a real Query API: the bound `cypher()` sends ends a write on the SERVER and rolls it
 * back, after the client has already given up. Runs only in the `neo4j` lane against a disposable
 * loopback Neo4j (2026.x for the Query API's `maxExecutionTime`).
 */
import { afterAll, describe, expect, it } from 'vitest';

const uri = process.env.V10R_NEO4J_REHEARSAL_URI ?? '';
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(uri)) {
	throw new Error('The neo4j lane runs only against a disposable local Neo4j (V10R_NEO4J_REHEARSAL_URI).');
}
process.env.NEO4J_URI = uri;
process.env.NEO4J_USERNAME = 'neo4j';
process.env.NEO4J_PASSWORD = 'rehearsal';
const { cypher } = await import('./index');

// Creates 100 probe nodes, then keeps the transaction busy for several seconds before it commits.
const SLOW_WRITE = `UNWIND range(1, 100) AS i CREATE (:BoundProbe {i: i})
	WITH count(*) AS created UNWIND range(1, 400000000) AS x WITH created, x WHERE x % 7 = 0
	RETURN created, count(*) AS n`;
const probes = async () => (await cypher<{ n: number }>('MATCH (p:BoundProbe) RETURN count(p) AS n'))[0]?.n;

afterAll(async () => {
	await cypher('MATCH (p:BoundProbe) DELETE p');
});

describe('server-side execution bound (row 42)', () => {
	it('ends a write the client abandoned, and rolls it back', async () => {
		const started = performance.now();
		await expect(cypher(SLOW_WRITE, undefined, { timeoutMs: 1_500 })).rejects.toMatchObject({ answered: false });
		// The client gave up at 1.5 s; the server bound is 2 s (plus its monitor interval).
		await new Promise((resolve) => setTimeout(resolve, 6_000));
		expect(await probes()).toBe(0);
		expect(performance.now() - started).toBeLessThan(15_000);
	});

	it('lets a write that finishes inside its bound commit', async () => {
		await cypher('UNWIND range(1, 3) AS i CREATE (:BoundProbe {i: i})', undefined, { timeoutMs: 5_000 });
		expect(await probes()).toBe(3);
	});
});

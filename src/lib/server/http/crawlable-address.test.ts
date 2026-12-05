import { describe, expect, it } from 'vitest';
import { CRAWLABLE_QUERY, crawlableAddress, PUBLIC_ROUTE_PREFIX, WHOLE_QUERY } from './crawlable-address.ts';

const at = (address: string) => new URL(address, 'https://www.v10r.dev');
const ANATOMY = `${PUBLIC_ROUTE_PREFIX}/ontology/[id]`;

describe('crawlableAddress', () => {
	it('leaves a bare path alone', () => {
		expect(crawlableAddress(ANATOMY, at('/ontology/agentic-architecture'))).toBeNull();
		expect(crawlableAddress(ANATOMY, at('/ontology/agentic-architecture?'))).toBeNull();
	});

	it('keeps the listed parameters and nothing else', () => {
		expect(crawlableAddress(ANATOMY, at('/ontology/agentic-architecture?view=evidence'))).toBeNull();
		expect(
			crawlableAddress(
				ANATOMY,
				at(
					'/de/ontology/agentic-architecture?from=strata&view=adoption&cond=a%2Fb%3Asatisfied&cond=c%3Aunsatisfied&q=x',
				),
			),
		).toBe('/de/ontology/agentic-architecture?view=adoption');
	});

	it('collapses every planner-condition state of a record onto one address', () => {
		const states = ['satisfied', 'unsatisfied'];
		const addresses = new Set<string | null>();
		for (const first of states)
			for (const second of states)
				for (const order of [0, 1]) {
					const cond = [`one:${first}`, `two:${second}`];
					if (order) cond.reverse();
					const query = new URLSearchParams([
						['view', 'adoption'],
						...cond.map((c) => ['cond', c] as [string, string]),
					]);
					addresses.add(crawlableAddress(ANATOMY, at(`/ontology/x?${query}`)));
				}
		expect([...addresses]).toEqual(['/ontology/x?view=adoption']);
	});

	it('gives an unlisted public route the path alone', () => {
		expect(crawlableAddress(`${PUBLIC_ROUTE_PREFIX}/docs/stack/[slug]`, at('/docs/stack/drizzle?utm=1&x=2'))).toBe(
			'/docs/stack/drizzle',
		);
		expect(crawlableAddress(PUBLIC_ROUTE_PREFIX, at('/?x=1'))).toBe('/');
	});

	it('does not govern routes outside the public pages', () => {
		expect(crawlableAddress('/api/search', at('/api/search?q=x'))).toBeNull();
		expect(crawlableAddress('/[[locale=locale]]/auth/login', at('/auth/login?redirect=/desk'))).toBeNull();
		expect(crawlableAddress(null, at('/wp-admin?x=1'))).toBeNull();
	});

	it('leaves a whole-query route untouched', () => {
		const route = `${PUBLIC_ROUTE_PREFIX}/showcases/experiences/[[experience]]`;
		expect(CRAWLABLE_QUERY[route]).toBe(WHOLE_QUERY);
		expect(crawlableAddress(route, at('/showcases/experiences/heat-flow?area=12&round=r3'))).toBeNull();
	});
});

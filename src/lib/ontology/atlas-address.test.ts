import { describe, expect, it } from 'vitest';
import { anatomyHref, atlasHref } from './atlas-address';

describe('Atlas addresses', () => {
	it('is the bare path when nothing is set', () => {
		expect(atlasHref()).toBe('/ontology');
		expect(atlasHref({ perspective: null, id: null, q: '', rel: [] })).toBe('/ontology');
		expect(anatomyHref('rate-limiting')).toBe('/ontology/rate-limiting');
	});

	it('spells the perspective, the selection, the finder and the relationship types', () => {
		const href = atlasHref({
			perspective: 'wheel',
			id: 'a',
			q: 'two words',
			kind: 'pattern',
			rel: ['composes', 'references'],
		});
		expect(href).toBe('/ontology?perspective=wheel&id=a&q=two+words&kind=pattern&rel=composes&rel=references');
	});

	it('opens a record with the way back and the Explorer’s reading state', () => {
		const href = anatomyHref('a b', {
			from: 'strata',
			view: 'adoption',
			cond: ['c1:satisfied', 'c2:unsatisfied'],
			q: 'x',
		});
		expect(href).toBe('/ontology/a%20b?from=strata&view=adoption&cond=c1%3Asatisfied&cond=c2%3Aunsatisfied&q=x');
	});

	it('asks the server to settle conditions with `settle`, after the reading state', () => {
		expect(anatomyHref('a', { from: 'strata', settle: ['c1:satisfied'], q: 'x' })).toBe(
			'/ontology/a?from=strata&settle=c1%3Asatisfied&q=x',
		);
	});
});

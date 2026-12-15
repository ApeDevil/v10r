import { describe, expect, it } from 'vitest';
import { atlasMatches, atlasReaderState } from '#lib/ontology/atlas-reader-state.ts';
import { recordDetailsOf } from '#lib/ontology/atlas-record-details.ts';
import { RELATIONSHIP_TYPES } from '#patterns/schema.ts';
import { REGISTRY } from '../registry';
import { anatomyPage } from './anatomy-view';
import { atlasView } from './atlas-view';

const bare = atlasView(new URLSearchParams());
const groups = bare.options.groups.map((group) => group.id);
const ids = REGISTRY.patterns.map((record) => record.id);
const QUERIES = [
	'',
	`id=${ids[0]}`,
	'kind=pattern',
	'maturity=proven',
	`group=${groups[0]}&kind=principle`,
	`group=${groups.at(-1)}&maturity=demonstrated&id=${ids[3]}`,
	'q=cache&kind=pattern',
	'q=rate+limit&group=security',
	'rel=builds_on&rel=composes',
	'kind=nonsense&maturity=',
];

/** The server's answer for the part of the address it still answers: the perspective and the search. */
const searchedFor = (query: URLSearchParams) =>
	atlasView(new URLSearchParams(query.has('q') ? { q: query.get('q') ?? '' } : {})).matches;

describe('the Atlas reader state read in the browser', () => {
	it.each(QUERIES)('narrows and selects as the server did for "%s"', (search) => {
		const query = new URLSearchParams(search);
		const server = atlasView(query);
		const reader = atlasReaderState(query, bare.options);
		expect(reader.narrowing).toMatchObject({
			kind: server.filters.kind,
			maturity: server.filters.maturity,
			group: server.filters.group,
		});
		expect(atlasMatches(bare.atlas.records, reader.narrowing, searchedFor(query))).toEqual(server.matches);
		expect(reader.id).toBe(server.selected?.id ?? null);
		expect(reader.narrowing.rel.length > 0 ? reader.narrowing.rel : [...RELATIONSHIP_TYPES]).toEqual(
			server.relationshipTypes,
		);
	});

	it.each(ids.slice(0, 40))('finds what the selection card says of %s in that record’s own page data', (id) => {
		const server = atlasView(new URLSearchParams({ id }));
		const page = anatomyPage(id, new URLSearchParams()) ?? {};
		expect(recordDetailsOf(page)).toEqual({ summary: server.selected?.summary, chain: server.selected?.chain });
	});

	it('says nothing of data that is not a record page', () => {
		expect(recordDetailsOf({})).toEqual({});
		expect(recordDetailsOf({ title: 'x', reading: {} })).toEqual({});
	});
});

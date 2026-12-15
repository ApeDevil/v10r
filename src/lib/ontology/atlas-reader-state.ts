/**
 * Reader state of the Ontology Atlas (`/ontology`): which record is selected and how the reader has
 * narrowed the stage, as opposed to how the ontology is drawn.
 *
 * Each Atlas perspective is a file (#lib/server/http/static-delivery.ts) that holds every record and
 * relationship. The selection (`id`), the finder's filters and the relationship types drawn are read
 * from the address here, in the browser, so an address that names them is answered by that file;
 * only the perspective and the search (`q`) change what the server draws.
 *
 * Client-safe: plain values only.
 */
import { anatomyReaderState } from './anatomy-reader-state.ts';

export interface AtlasReaderState {
	/** The selected record, as the address names it; null when nothing is selected. */
	id: string | null;
	narrowing: ReturnType<typeof anatomyReaderState>['narrowing'];
}

type Query = Pick<URLSearchParams, 'get' | 'getAll'>;

/** The values the finder offers, as the Atlas view lists them. */
export interface AtlasFinderOptions {
	kinds: readonly string[];
	maturities: readonly string[];
	groups: readonly { id: string }[];
	relationshipTypes: readonly string[];
}

export function atlasReaderState(params: Query, options: AtlasFinderOptions): AtlasReaderState {
	return {
		id: params.get('id')?.slice(0, 120) || null,
		narrowing: anatomyReaderState(
			params,
			{},
			{
				...options,
				views: [],
				groups: options.groups.map((group) => group.id),
				relationships: options.relationshipTypes,
			},
		).narrowing,
	};
}

/** What the finder's filters read of a record. */
export interface FiledRecord {
	id: string;
	kind: string;
	maturity: string;
	group: string;
}

/**
 * The ids the search and the filters leave, in rank order (`searched`, the server's ranking for
 * `q`) or in registry order; null when nothing narrows. The same filters as the Explorer's finder.
 */
export function atlasMatches(
	records: readonly FiledRecord[],
	filters: { kind: string; maturity: string; group: string },
	searched: readonly string[] | null,
): string[] | null {
	if (!searched && !filters.kind && !filters.maturity && !filters.group) return null;
	const byId = new Map(records.map((record) => [record.id, record]));
	return (searched ?? records.map((record) => record.id)).filter((id) => {
		const record = byId.get(id);
		return (
			record !== undefined &&
			(!filters.kind || record.kind === filters.kind) &&
			(!filters.maturity || record.maturity === filters.maturity) &&
			(!filters.group || record.group === filters.group)
		);
	});
}

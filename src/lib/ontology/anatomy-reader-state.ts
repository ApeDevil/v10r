/**
 * Reader state of an Anatomy page (`/ontology/<id>`): what the address says about how one reader
 * is looking at the record, as opposed to which record it is.
 *
 * The record's page is a file (#lib/server/http/static-delivery.ts) that holds all five Explorer
 * readings. Which reading is open (`view`), the stage to go back to (`from`, else the one this
 * device chose last, else the default for its screen) and the finder's narrowing carried for the
 * way back are read from the address here, in the browser for a file and on the server for a
 * rendered page: one function, so the two cannot disagree. Settled planner conditions (`cond`) are
 * not reader state in this sense: they change what the planner computes, and stay on the server.
 *
 * Client-safe: plain values only.
 */
import { isStagePerspective, type StagePerspective } from './atlas-layout.ts';

/** What the device says, where the address does not name a stage. */
export interface ReaderDevice {
	/** The stage perspective this device chose last (the cookie), if any. */
	remembered?: string | null;
	/** A phone-sized client: its first perspective is the Plate. */
	compact?: boolean;
}

/** The values a narrowing parameter may take; anything else is read as not narrowed. */
export interface Narrowable {
	views: readonly string[];
	kinds: readonly string[];
	maturities: readonly string[];
	groups: readonly string[];
	relationships: readonly string[];
}

export interface AnatomyReaderState {
	/** The Explorer reading that is open; null until the reader asks for one. */
	view: string | null;
	stage: StagePerspective;
	narrowing: { q: string; kind: string; maturity: string; group: string; rel: string[] };
}

/** The part of a query this reads: the browser's page state offers a read-only one. */
type Query = Pick<URLSearchParams, 'get' | 'getAll'>;

/** The stage perspective a page without a stage of its own returns to. */
export function returnStage(params: Query, device: ReaderDevice): StagePerspective {
	const from = params.get('from');
	if (from && isStagePerspective(from)) return from;
	if (device.remembered && isStagePerspective(device.remembered)) return device.remembered;
	return device.compact ? 'plate' : 'strata';
}

const oneOf = (value: string | null, allowed: readonly string[]): string =>
	value !== null && allowed.includes(value) ? value : '';

export function anatomyReaderState(params: Query, device: ReaderDevice, allowed: Narrowable): AnatomyReaderState {
	const asked = allowed.relationships.filter((type) => params.getAll('rel').includes(type));
	return {
		view: oneOf(params.get('view'), allowed.views) || null,
		stage: returnStage(params, device),
		narrowing: {
			q: (params.get('q') ?? '').slice(0, 200),
			kind: oneOf(params.get('kind'), allowed.kinds),
			maturity: oneOf(params.get('maturity'), allowed.maturities),
			group: oneOf(params.get('group'), allowed.groups),
			// All relationship types drawn is the same as none named.
			rel: asked.length < allowed.relationships.length ? asked : [],
		},
	};
}

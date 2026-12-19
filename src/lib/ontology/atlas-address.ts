/**
 * The Ontology Atlas's addresses: the URL is the state, and these two functions are the only place
 * that spells it.
 *
 * `/ontology` draws the whole ontology: `perspective` (an Atlas perspective), `id` (the selected
 * record), the finder's `q`, `kind`, `maturity` and `group`, and repeated `rel` (the relationship
 * types drawn). `/ontology/<id>` opens one record (Anatomy): `from` names the stage perspective to
 * return to, `view` and `cond` are the Explorer's own reading state, and the finder's state rides
 * along so the way back loses nothing. `settle` is what a condition's form submits: the same
 * conditions as `cond`, but asked of the server, which renders the plan for them.
 *
 * Client-safe: plain values only.
 */

export const ATLAS_PATH = '/ontology';

/** What the reader has narrowed the Atlas to; carried through every link. */
export interface AtlasNarrowing {
	q?: string | null;
	kind?: string | null;
	maturity?: string | null;
	group?: string | null;
	/** Relationship types drawn; empty or absent means all of them. */
	rel?: readonly string[];
}

export interface AtlasAddress extends AtlasNarrowing {
	perspective?: string | null;
	id?: string | null;
}

export interface AnatomyAddress extends AtlasNarrowing {
	/** The stage perspective the reader came from. */
	from?: string | null;
	/** The Explorer perspective (how the one record is read). */
	view?: string | null;
	/** Settled planner conditions, `<condition id>:<satisfied|unsatisfied>`. */
	cond?: readonly string[];
	/** The same, submitted by a condition's form for the server to plan. */
	settle?: readonly string[];
}

function query(entries: Record<string, string | null | undefined | readonly string[]>): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(entries)) {
		if (typeof value === 'string') {
			if (value) params.set(key, value);
		} else if (value) for (const item of value) params.append(key, item);
	}
	const text = params.toString();
	return text ? `?${text}` : '';
}

export function atlasHref(address: AtlasAddress = {}): string {
	const { perspective, id, q, kind, maturity, group, rel } = address;
	return `${ATLAS_PATH}${query({ perspective, id, q, kind, maturity, group, rel })}`;
}

export function anatomyHref(id: string, address: AnatomyAddress = {}): string {
	const { from, view, cond, settle, q, kind, maturity, group, rel } = address;
	return `${ATLAS_PATH}/${encodeURIComponent(id)}${query({ from, view, cond, settle, q, kind, maturity, group, rel })}`;
}

/**
 * What the server draws for an Atlas address: the perspective and the search. Everything else the
 * address names is reader state, read in the browser (`atlas-reader-state.ts`).
 */
export const ATLAS_SERVER_QUERY = ['perspective', 'q'] as const;

/** Under this dependency the Atlas loads its data again when the address asks for another perspective or search. */
export const ATLAS_ANSWERED = 'app:atlas-answered';

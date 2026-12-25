/**
 * Movement census: what one useful operation (a page view, a search, a tool call) moved across a
 * boundary, read against three rules of Data Movement Efficiency
 * (`docs/foundation/cost-efficient-design.md#data-movement-and-data-computation`):
 *
 * - **moved when used**: a transfer that only an interaction needs, moved before that interaction,
 *   is reported;
 * - **every class bounded**: a class of bytes that no ceiling of the built output holds is reported,
 *   not assumed small;
 * - **decoded and encoded apart**: the two are separate totals, and an encoding nobody observed is
 *   unknown, never its decoded size or zero, so the encoded total over the known lines is a lower
 *   bound (the `unknown-not-zero` rule of `resource-consumption-contract`).
 *
 * Pure: the census comes from a measurement (`scripts/perf/serve-build-output.ts` and a browser's
 * network log), the bounded classes from `CEILING_CLASSES` below. It measures nothing and stores
 * nothing; it reads what was measured.
 */

/** The classes of moved bytes, each its own line: never summed across before it is reported. */
export const BYTE_CLASSES = ['script', 'style', 'document', 'data', 'font', 'image', 'icon', 'model'] as const;
export type ByteClass = (typeof BYTE_CLASSES)[number];

/**
 * Which byte classes each ratchet of `src/lib/server/perf/budgets.json` holds, as
 * `scripts/perf/snapshot.ts` measures them: the script ceilings count each chunk with the
 * stylesheets it imports, `doc_html_kb` the largest document written as a file, and the transfer
 * ceilings each served file of their class as `#lib/server/perf/served-file-class.ts` classifies it.
 * A ceiling added there without a line here fails this module's test.
 */
export const CEILING_CLASSES: Readonly<Record<string, readonly ByteClass[]>> = {
	route_js_kb: ['script', 'style'],
	baseline_js_kb: ['script', 'style'],
	median_route_js_kb: ['script', 'style'],
	median_route_files: ['script', 'style'],
	total_client_js_kb: ['script', 'style'],
	doc_html_kb: ['document'],
	doc_total_kb: ['document'],
	markdown_largest_kb: ['document'],
	data_total_kb: ['data'],
	data_largest_kb: ['data'],
	page_data_kb: ['data'],
	search_shard_kb: ['data'],
	font_total_kb: ['font'],
	font_view_kb: ['font'],
	icon_total_kb: ['icon'],
	icon_view_kb: ['icon'],
	image_total_kb: ['image'],
	image_largest_kb: ['image'],
	model_total_kb: ['model'],
	model_largest_kb: ['model'],
	wasm_total_kb: ['script'],
	opt_in_capability_kb: ['script', 'model'],
};

/** One transfer (or a group of transfers of one class and one need) of a measured operation. */
export interface Transfer {
	name: string;
	byteClass: ByteClass;
	/** The interaction that needs it ("opening the palette"), or `view` when the operation itself uses it. */
	neededBy: string;
	requests: number;
	decodedKb: number;
	/** Bytes on the wire; `null` when the encoding was not observed or cannot be estimated. */
	encodedKb: number | null;
}

export interface ClassLine {
	byteClass: ByteClass;
	decodedKb: number;
	/** The encoded total of the class, or `null` when any transfer in it has no known encoding. */
	encodedKb: number | null;
	bounded: boolean;
}

export interface CensusReading {
	classes: ClassLine[];
	decodedKb: number;
	/** The encoded total over the transfers whose encoding is known. */
	encodedKnownKb: number;
	/** False when some encoding is unknown: then `encodedKnownKb` is a lower bound, not the figure. */
	encodedComplete: boolean;
	/** Transfers that an interaction needs, moved before it. */
	movedBeforeUse: Transfer[];
	/** Classes that moved and that no ceiling holds. */
	unbounded: ByteClass[];
}

/** The classes a set of ceilings holds; a ceiling this module does not know is an error, not a gap. */
export function boundedClasses(ceilings: Readonly<Record<string, number>>): Set<ByteClass> {
	const bounded = new Set<ByteClass>();
	for (const name of Object.keys(ceilings)) {
		const classes = CEILING_CLASSES[name];
		if (!classes) throw new Error(`No byte class is declared for the ceiling ${name} (CEILING_CLASSES)`);
		for (const byteClass of classes) bounded.add(byteClass);
	}
	return bounded;
}

/** The census of one operation, by class, with what it moved before use and outside a ceiling. */
export function readCensus(transfers: readonly Transfer[], bounded: ReadonlySet<ByteClass>): CensusReading {
	const classes: ClassLine[] = [];
	for (const byteClass of BYTE_CLASSES) {
		const of = transfers.filter((transfer) => transfer.byteClass === byteClass);
		if (of.length === 0) continue;
		const known = of.every((transfer) => transfer.encodedKb !== null);
		classes.push({
			byteClass,
			decodedKb: of.reduce((sum, transfer) => sum + transfer.decodedKb, 0),
			encodedKb: known ? of.reduce((sum, transfer) => sum + (transfer.encodedKb ?? 0), 0) : null,
			bounded: bounded.has(byteClass),
		});
	}
	return {
		classes,
		decodedKb: transfers.reduce((sum, transfer) => sum + transfer.decodedKb, 0),
		encodedKnownKb: transfers.reduce((sum, transfer) => sum + (transfer.encodedKb ?? 0), 0),
		encodedComplete: transfers.every((transfer) => transfer.encodedKb !== null),
		movedBeforeUse: transfers.filter((transfer) => transfer.neededBy !== 'view'),
		unbounded: classes.filter((line) => !line.bounded).map((line) => line.byteClass),
	};
}

/**
 * What the Atlas's selection card says of a record beyond the stage's own data: its summary and
 * what adopting it builds. Both come with the record's Anatomy page data, a file the build already
 * writes (`/ontology/<id>/__data.json`), so selecting a record costs one cached file and no function
 * run, and no Atlas file carries every record's summary.
 *
 * Client-safe.
 */

export interface AtlasRecordDetails {
	summary: string;
	/** Every record adopting it builds, in adoption order. */
	chain: string[];
}

interface AnatomyPageData {
	reading?: { focus?: { summary: string; prerequisites: { id: string }[] } };
}

/** The details in an Anatomy page's data; empty when it holds no record. */
export function recordDetailsOf(data: Record<string, unknown>): Partial<AtlasRecordDetails> {
	const focus = (data as AnatomyPageData).reading?.focus;
	return focus ? { summary: focus.summary, chain: focus.prerequisites.map((step) => step.id) } : {};
}

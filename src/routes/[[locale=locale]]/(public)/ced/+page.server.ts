import { error } from '@sveltejs/kit';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import type { DocEntry } from '#lib/docs/types.ts';
import { costDiscipline } from '#lib/server/docs/cost-discipline.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { principleView } from '#lib/server/patterns/index.ts';

/** The registry record this page presents; the page is its public face beside the Ontology Atlas. */
const PRINCIPLE_ID = 'cost-efficient-design';

/**
 * The references the Cost Engineering Lab stands on: files by default, a cache in front of a render,
 * a cost claim held by a gate, the payload ratchet. Each must stay a reference of the principle;
 * the build stops here when one is no longer, instead of the lab linking a record that says otherwise.
 */
const LAB_RECORD_IDS = [
	'static-delivery',
	'hierarchical-cache',
	'resource-consumption-contract',
	'performance-budget-ratchet',
];

// A file like every public page: everything here is read at build time from the canonical
// documentation and the pattern registry, and the page reads no query, cookie or database.
export const load = () => {
	const published = new Set(
		Object.values(getManifest()).flatMap((entries: DocEntry[]) => entries.map((entry) => entry.sourcePath)),
	);
	const principle = principleView(PRINCIPLE_ID, (path) => published.has(path));
	if (!principle) error(500, `The registry has no principle "${PRINCIPLE_ID}"`);
	const labRecords = LAB_RECORD_IDS.map((id) => principle.references.find((record) => record.id === id));
	const missing = LAB_RECORD_IDS.filter((_, i) => !labRecords[i]);
	if (missing.length > 0) error(500, `"${PRINCIPLE_ID}" no longer references ${missing.join(', ')}`);
	return {
		title: 'Cost-Efficient Design',
		discipline: costDiscipline(),
		principle,
		labRecords: labRecords.filter((record) => record !== undefined),
		// The lab's dated price list travels in the file's data, not in its script.
		prices,
	};
};

import { error } from '@sveltejs/kit';
import type { DocEntry } from '#lib/docs/types.ts';
import { costDiscipline } from '#lib/server/docs/cost-discipline.ts';
import { getManifest } from '#lib/server/docs/loader.ts';
import { principleView } from '#lib/server/patterns/index.ts';

/** The registry record this page presents; the page is its public face beside the Ontology Atlas. */
const PRINCIPLE_ID = 'cost-efficient-design';

// A file like every public page: everything here is read at build time from the canonical
// documentation and the pattern registry, and the page reads no query, cookie or database.
export const load = () => {
	const published = new Set(
		Object.values(getManifest()).flatMap((entries: DocEntry[]) => entries.map((entry) => entry.sourcePath)),
	);
	const principle = principleView(PRINCIPLE_ID, (path) => published.has(path));
	if (!principle) error(500, `The registry has no principle "${PRINCIPLE_ID}"`);
	return { title: 'Cost-Efficient Design', discipline: costDiscipline(), principle };
};

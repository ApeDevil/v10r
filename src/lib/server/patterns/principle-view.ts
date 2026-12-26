/**
 * One principle record as a page lays it out: its own summary, the records it references with the
 * reason it gives for each, and its documents. Derived from the registry, never hand-kept, so a
 * page that presents a principle (the `/cost-efficiency` page presents `cost-efficient-design`) moves with the
 * record: a reference added to the record appears on the page without an edit.
 */
import { graphOf } from '#patterns/pattern-graph.ts';
import { maturityOf } from '#patterns/schema.ts';
import { REGISTRY, type Registry } from './registry';
import { docsUrlFor } from './render';

export interface PrincipleReference {
	id: string;
	title: string;
	kind: string;
	summary: string;
	maturity: string;
	/** Why the principle references it, as the record says. */
	why: string;
}

export interface PrincipleDoc {
	path: string;
	note: string | null;
	/** The in-app page for the document; null when it is not published. */
	href: string | null;
}

export interface PrincipleView {
	id: string;
	title: string;
	summary: string;
	whenToUse: string;
	references: PrincipleReference[];
	docs: PrincipleDoc[];
}

/** The principle with this id; null when the id is not a principle record. */
export function principleView(
	id: string,
	isPublishedDoc: (path: string) => boolean,
	registry: Registry = REGISTRY,
): PrincipleView | null {
	const graph = graphOf(registry);
	const principle = graph.byId.get(id);
	if (!principle || principle.kind !== 'principle') return null;
	return {
		id: principle.id,
		title: principle.title,
		summary: principle.summary,
		whenToUse: principle.when_to_use,
		references: graph.edgesFrom(id, 'references').flatMap(({ to, why }) => {
			const record = graph.byId.get(to);
			return record
				? [
						{
							id: record.id,
							title: record.title,
							kind: record.kind,
							summary: record.summary,
							maturity: maturityOf(registry, record.id),
							why,
						},
					]
				: [];
		}),
		docs: principle.docs.map(({ path, note }) => ({
			path,
			note: note ?? null,
			href: docsUrlFor(path, isPublishedDoc(path.split('#')[0])),
		})),
	};
}

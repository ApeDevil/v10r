import type { DocEntry } from '#lib/docs/types.ts';
import { deriveTitle, parseFrontmatter } from './doc-filter';
import { getRawMarkdown } from './manifest';

export interface DocTopic {
	readonly id: string;
	readonly title: string;
	readonly documents: readonly Pick<DocEntry, 'slug' | 'title' | 'description'>[];
}

const GENERAL_TOPIC = 'general';

/** A topic is a directory of the section, named by the heading of its README. */
function topicTitle(section: string, id: string): string {
	const readme = getRawMarkdown(`docs/${section}/${id}/README.md`);
	return (readme && deriveTitle(parseFrontmatter(readme).body)) || id;
}

/** The documents of a section by topic, in alphabetical order, with the ones outside a directory first. */
export function topicsOf(entries: readonly DocEntry[]): DocTopic[] {
	return Object.entries(Object.groupBy(entries, (entry) => entry.group ?? GENERAL_TOPIC))
		.map(([id, documents = []]) => ({
			id,
			title: id === GENERAL_TOPIC ? 'Across the app' : topicTitle(documents[0].section, id),
			documents: documents.map(({ slug, title, description }) => ({ slug, title, description })),
		}))
		.sort((a, b) => (a.id === GENERAL_TOPIC ? -1 : b.id === GENERAL_TOPIC ? 1 : a.title.localeCompare(b.title)));
}

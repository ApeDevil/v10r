import type { DocEntry } from '#lib/docs/types.ts';
import { deriveTitle, parseFrontmatter } from './doc-filter';
import { getRawMarkdown } from './manifest';
import { ROOT_DOCS } from './markdown-urls';

export interface DocTopic {
	readonly id: string;
	readonly title: string;
	readonly documents: readonly { href: string; title: string; description: string }[];
}

const GENERAL_TOPIC = 'general';

/** A topic is a directory of the section, named by the heading of its README. */
function topicTitle(section: string, id: string): string {
	const readme = getRawMarkdown(`docs/${section}/${id}/README.md`);
	return (readme && deriveTitle(parseFrontmatter(readme).body)) || id;
}

/** The documents of a section by topic, in alphabetical order, with the ones outside a directory first. */
function topicsOf(entries: readonly DocEntry[]): DocTopic[] {
	return Object.entries(Object.groupBy(entries, (entry) => entry.group ?? GENERAL_TOPIC))
		.map(([id, documents = []]) => ({
			id,
			title: id === GENERAL_TOPIC ? 'Across the app' : topicTitle(documents[0].section, id),
			documents: documents.map(({ section, slug, title, description }) => ({
				href: `/docs/${section}/${slug}`,
				title,
				description,
			})),
		}))
		.sort((a, b) => (a.id === GENERAL_TOPIC ? -1 : b.id === GENERAL_TOPIC ? 1 : a.title.localeCompare(b.title)));
}

/** The topics of the Blueprint, whose general one opens with the documents about the whole repository. */
export function blueprintTopics(entries: readonly DocEntry[]): DocTopic[] {
	const wholeRepository = ROOT_DOCS.map(({ slug, title, description }) => ({
		href: `/docs/${slug}`,
		title,
		description,
	}));
	return topicsOf(entries).map((topic) =>
		topic.id === GENERAL_TOPIC ? { ...topic, documents: [...wholeRepository, ...topic.documents] } : topic,
	);
}

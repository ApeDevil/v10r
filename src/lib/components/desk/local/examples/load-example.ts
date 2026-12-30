import { getLocale } from '#lib/i18n/index.ts';
import { type ExampleName, type ExampleProject, exampleFiles } from './example-project.ts';

/** Each reader loads the texts of one language. */
const TEXTS: Record<ReturnType<typeof getLocale>, () => Promise<Record<ExampleName, ExampleProject>>> = {
	en: async () => (await import('./examples.en.ts')).ENGLISH_EXAMPLES,
	de: async () => (await import('./examples.de.ts')).GERMAN_EXAMPLES,
	ru: async () => (await import('./examples.ru.ts')).RUSSIAN_EXAMPLES,
};

export async function loadExample(name: ExampleName) {
	const example = (await TEXTS[getLocale()]())[name];
	return { name: example.name, files: exampleFiles(example) };
}

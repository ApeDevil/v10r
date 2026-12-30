import { getLocale } from '#lib/i18n/index.ts';
import { type ExampleName, type ExampleProject, exampleFiles } from './example-project.ts';

/** Each reader loads the texts of one language. */
const TEXTS: Record<ReturnType<typeof getLocale>, () => Promise<{ EXAMPLES: Record<ExampleName, ExampleProject> }>> = {
	en: () => import('./examples.en.ts'),
	de: () => import('./examples.de.ts'),
	ru: () => import('./examples.ru.ts'),
};

export async function loadExample(name: ExampleName) {
	const { EXAMPLES } = await TEXTS[getLocale()]();
	const example = EXAMPLES[name];
	return { name: example.name, files: exampleFiles(example) };
}

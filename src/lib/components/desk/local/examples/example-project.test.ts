import { describe, expect, it } from 'vitest';
import { stumblingBlocks } from './example-checks.fixture.ts';
import { EXAMPLE_NAMES, exampleFiles } from './example-project.ts';
import { GERMAN_EXAMPLES as GERMAN } from './examples.de.ts';
import { ENGLISH_EXAMPLES as ENGLISH } from './examples.en.ts';
import { RUSSIAN_EXAMPLES as RUSSIAN } from './examples.ru.ts';

const LANGUAGES = { English: ENGLISH, German: GERMAN, Russian: RUSSIAN };
const cases = Object.entries(LANGUAGES).flatMap(([language, examples]) =>
	EXAMPLE_NAMES.map((name) => ({ language, name, example: examples[name] })),
);

describe('the ready-made projects', () => {
	it.each(cases)('$name in $language opens in its editors, and its links lead somewhere', async ({ example }) => {
		expect(await stumblingBlocks(exampleFiles(example))).toEqual([]);
	});

	it('say the same in every language', () => {
		const shape = (name: (typeof EXAMPLE_NAMES)[number]) => (examples: typeof ENGLISH) =>
			examples[name].files.map((file) =>
				'rows' in file ? file.rows.map((row) => row.map(sameEverywhere)) : Object.keys(file),
			);
		const sameEverywhere = (cell: string) => (/^[=\d]/.test(cell) ? cell : 'words');
		for (const name of EXAMPLE_NAMES) {
			expect(shape(name)(GERMAN)).toEqual(shape(name)(ENGLISH));
			expect(shape(name)(RUSSIAN)).toEqual(shape(name)(ENGLISH));
		}
	});
});

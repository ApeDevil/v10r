import { resolve } from 'node:path';
import { type PlacedGlyph, posedTogether } from '#lib/glyphs/glyph-transition.ts';
import { svgPaths } from '#lib/glyphs/svg-backend.ts';
import { loadRegistry } from '../../../pattern-library/load.ts';
import { answerIntent, INTENT_SETS } from '../../patterns/intent-answers.ts';
import { mcpAnswerBytes } from '../held-results/measure-counts.ts';
import { pictureAt } from '../motion-work/moving-pictures.ts';

const LOW_PHONE_PIXELS = 328;
const UNFOLD_PICTURES = 34;

const { registry, error } = loadRegistry(resolve(import.meta.dirname, '../../../pattern-library'));
if (!registry) throw new Error(error ?? 'registry did not load');
const library = registry;

const answers = new Map<string, ReturnType<typeof answerIntent>[]>();
function answersTo(...sets: string[]) {
	return sets.flatMap((set) => {
		const rows = answers.get(set) ?? INTENT_SETS[set]().map((entry) => answerIntent(library, entry));
		answers.set(set, rows);
		return rows;
	});
}
const rightFirst = (rows: ReturnType<typeof answerIntent>[]) =>
	rows.filter((row) => row.outcome === 'resolved' && row.rank === 1).length;
const rightFirstIn = (language: string) =>
	rightFirst(answersTo('languages').filter((row) => row.stratum.startsWith(`${language} `)));

type Outlines = Map<string, string>;

export function outlinesWritten(draw: (glyphs: PlacedGlyph[]) => Outlines): number {
	const picture = pictureAt('unfold', LOW_PHONE_PIXELS);
	let before: Outlines = new Map();
	let written = 0;
	for (let index = 0; index <= UNFOLD_PICTURES; index++) {
		const outlines = draw(picture(index / UNFOLD_PICTURES).pose as PlacedGlyph[]);
		if (index > 0) for (const [key, d] of outlines) if (before.get(key) !== d) written++;
		before = outlines;
	}
	return written;
}

const glyphByGlyph = (glyphs: PlacedGlyph[]): Outlines =>
	new Map(glyphs.flatMap(({ key, pose }) => svgPaths(pose).map((path) => [`${key} ${path.key}`, path.d] as const)));

/** The whole stage as one pose, as before #522. */
export const asOnePose = (glyphs: PlacedGlyph[]): Outlines =>
	new Map(svgPaths(posedTogether(glyphs)).map(({ key, d }) => [key, d]));

export const COUNTED_BENCHMARKS: Record<string, () => number> = {
	'discovery-right-first-english': () => rightFirst(answersTo('intent2')),
	'discovery-right-first-german': () => rightFirstIn('de'),
	'discovery-right-first-russian': () => rightFirstIn('ru'),
	'planner-unclear-adopted': () =>
		answersTo('ambiguity', 'ambiguity2').filter((row) => row.outcome === 'ambiguous' && row.chosen !== null).length,
	'planner-clear-adopted-right': () =>
		answersTo('ambiguity', 'ambiguity2').filter((row) => row.outcome === 'resolved' && row.chosen && !row.wrongAdoption)
			.length,
	'mcp-answer-bytes': mcpAnswerBytes,
	'glyph-unfold-outlines': () => outlinesWritten(glyphByGlyph),
};

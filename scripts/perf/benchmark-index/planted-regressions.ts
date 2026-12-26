export interface CountRegression {
	what: string;
	file: string;
	from: string;
	to: string;
	/** The benchmarks that must get worse. Others may move with them and are printed. */
	worsens: string[];
}

export const COUNT_REGRESSIONS: readonly CountRegression[] = [
	{
		what: 'the planner no longer asks when another record clearly outranks its pick (#528 undone in part)',
		file: 'pattern-library/planner.ts',
		from: 'export const OUTRANKS_RATIO = 1.1;',
		to: 'export const OUTRANKS_RATIO = Number.POSITIVE_INFINITY;',
		worsens: ['planner-unclear-adopted'],
	},
	{
		what: 'the planner always asks',
		file: 'pattern-library/planner.ts',
		from: 'if (candidate.exact || candidate.place !== null) return true;',
		to: 'if (candidate) return false;',
		worsens: ['planner-clear-adopted-right'],
	},
	{
		what: 'German and Russian words are no longer translated (#527 undone)',
		file: 'pattern-library/word-translation.ts',
		from: 'if (!language) return undefined;',
		to: 'if (language || !language) return undefined;',
		worsens: ['discovery-right-first-german', 'discovery-right-first-russian'],
	},
	{
		what: 'search ignores how people describe a problem (#434 undone in part)',
		file: 'pattern-library/search.ts',
		from: 'const INTENT_WEIGHT = 2;',
		to: 'const INTENT_WEIGHT = 0;',
		worsens: ['discovery-right-first-english'],
	},
	{
		what: 'an excerpt no longer stops at a section (#435 undone in part)',
		file: 'pattern-library/excerpt.ts',
		from: 'const WINDOW_CHARS = 8_000;',
		to: 'const WINDOW_CHARS = 80_000;',
		worsens: ['mcp-answer-bytes'],
	},
	{
		what: 'a glyph that unfolds is drawn where it stands, not moved as a group (#522 undone in part)',
		file: 'src/lib/glyphs/glyph-transition.ts',
		from: 'glyphs.push({ key: item.key, pose, slot: nearer(slot, index), layer: index });',
		to: 'const { origin, scale } = nearer(slot, index);\n\t\t\tglyphs.push({ key: item.key, pose: placePose(pose, origin, scale), slot: { origin: [0, 0, 0], scale: 1 }, layer: index });',
		worsens: ['glyph-unfold-outlines'],
	},
];

import { describe, expect, it } from 'vitest';
import { box, cylinder, feature, type GlyphDefinition, prism } from './glyph-definition.ts';
import { validateGlyphs } from './glyph-validation.ts';

const sound: GlyphDefinition = {
	id: 'sound',
	level: 'G1',
	intent: 'a housing with a pipe touching it',
	features: [
		feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')]),
		feature('pipe', 'pipe', [cylinder('stub', 'x', 0.06, 0.1, [0.25, 0, 0], 'heating-flow')]),
	],
};
const codes = (definitions: GlyphDefinition[]) => validateGlyphs(definitions).map((diagnostic) => diagnostic.code);
const withSolids = (...solids: Parameters<typeof feature>[2]): GlyphDefinition => ({
	...sound,
	features: [feature('housing', 'housing', solids)],
});

describe('validateGlyphs', () => {
	it('accepts solids that touch', () => {
		expect(validateGlyphs([sound])).toEqual([]);
	});

	it.each([
		['invalid-id', [{ ...sound, id: 'Not Kebab' }]],
		['duplicate-id', [sound, sound]],
		['missing-reference', [{ ...sound, from: 'nowhere' }]],
		['missing-reference', [{ ...sound, without: ['nothing-inherited'] }]],
		['missing-reference', [{ ...sound, members: [{ id: 'unit', glyph: 'nowhere', at: [0, 0, 0] }] }]],
		[
			'cyclic-reference',
			[
				{ ...sound, from: 'other' },
				{ ...sound, id: 'other', from: 'sound' },
			],
		],
		['cyclic-reference', [{ ...sound, features: [], members: [{ id: 'self', glyph: 'sound', at: [0, 0, 0] }] }]],
		['invalid-dimension', [withSolids(box('shell', [0.4, 0, 0.4], [0, 0, 0], 'casing'))]],
		['invalid-dimension', [withSolids(box('shell', [0.4, Number.NaN, 0.4], [0, 0, 0], 'casing'))]],
		// A prism's outline must be convex and counter-clockwise: this one is wound the wrong way.
		[
			'invalid-dimension',
			[
				withSolids(
					prism(
						'shell',
						'y',
						[
							[1, 0],
							[-1, -1],
							[-1, 1],
						],
						[0.4, 0.4, 0.4],
						[0, 0, 0],
						'casing',
					),
				),
			],
		],
		['outside-cell', [withSolids(box('shell', [0.4, 0.4, 0.4], [0.4, 0, 0], 'casing'))]],
		['outside-frame', [withSolids(box('shell', [0.2, 0.2, 0.2], [0.4, -0.4, 0.4], 'casing'))]],
		[
			'solids-intersect',
			[
				withSolids(
					box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing'),
					box('inner', [0.2, 0.2, 0.2], [0.15, 0, 0], 'trim'),
				),
			],
		],
		[
			'over-budget',
			[
				withSolids(
					...Array.from({ length: 13 }, (_, index) =>
						box(`b${index}`, [0.04, 0.04, 0.04], [-0.4 + index * 0.06, 0, 0], 'trim'),
					),
				),
			],
		],
	] as [string, GlyphDefinition[]][])('reports %s', (code, definitions) => {
		expect(codes(definitions)).toContain(code);
	});

	it('reports in a stable order', () => {
		const broken = [
			{ ...sound, id: 'b', from: 'nowhere' },
			{ ...sound, id: 'a', from: 'nowhere' },
		];
		expect(validateGlyphs(broken)).toEqual(validateGlyphs([...broken].reverse()));
	});
});

describe('a solid stated to lie inside a feature', () => {
	const wall = feature('wall', 'wall', [box('section', [0.1, 0.4, 0.4], [0, 0, 0], 'wall')]);
	const crossing = (length: number, inside?: string) =>
		feature('pipe', 'pipe', [
			{ ...cylinder('crossing', 'x', 0.06, length, [0, 0, 0], 'heating-flow'), ...(inside ? { inside } : {}) },
		]);
	const through = (pipe: ReturnType<typeof crossing>): GlyphDefinition => ({ ...sound, features: [wall, pipe] });

	it('may share its volume when it is wholly inside, flush faces included', () => {
		expect(validateGlyphs([through(crossing(0.1, 'wall'))])).toEqual([]);
	});

	it('still fails when nothing says the crossing is meant', () => {
		expect(codes([through(crossing(0.1))])).toEqual(['solids-intersect']);
	});

	it('fails when it sticks out of what it says it is inside', () => {
		expect(codes([through(crossing(0.3, 'wall'))])).toEqual(['not-inside', 'solids-intersect']);
	});

	it('fails when the feature it names is not there', () => {
		expect(codes([through(crossing(0.1, 'floor'))])).toEqual(['not-inside', 'solids-intersect']);
	});
});

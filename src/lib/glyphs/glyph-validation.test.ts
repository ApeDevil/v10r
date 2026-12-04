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

	it('stays valid inside a member: the reference travels with the member it belongs to', () => {
		const section = { ...through(crossing(0.1, 'wall')), id: 'section' };
		const system: GlyphDefinition = {
			id: 'system',
			level: 'G3',
			intent: 'two sections side by side',
			features: [],
			members: [
				{ id: 'left', glyph: 'section', at: [0, 0, -0.25], scale: 0.5 },
				{ id: 'right', glyph: 'section', at: [0, 0, 0.25], scale: 0.5 },
			],
		};
		expect(validateGlyphs([section, system])).toEqual([]);
	});

	it('does not reach across members: a wall in one member holds nothing of another', () => {
		const walled: GlyphDefinition = { ...sound, id: 'walled', features: [wall] };
		const piped: GlyphDefinition = { ...sound, id: 'piped', features: [crossing(0.1, 'wall')] };
		const system: GlyphDefinition = {
			id: 'system',
			level: 'G3',
			intent: 'a pipe placed in the wall of another member',
			features: [],
			members: [
				{ id: 'building', glyph: 'walled', at: [0, 0, 0] },
				{ id: 'line', glyph: 'piped', at: [0, 0, 0] },
			],
		};
		expect(codes([walled, piped, system])).toContain('solids-intersect');
		expect(codes([walled, piped, system])).toContain('not-inside');
	});

	it('is inherited with what holds it, and fails in a specialization that drops the holder', () => {
		const base = { ...through(crossing(0.1, 'wall')), id: 'base' };
		const kept: GlyphDefinition = {
			id: 'kept',
			level: 'G1',
			intent: 'the same, specialised',
			from: 'base',
			features: [],
		};
		const dropped: GlyphDefinition = { ...kept, id: 'dropped', without: ['wall'] };
		expect(validateGlyphs([base, kept])).toEqual([]);
		expect(codes([base, dropped])).toEqual(['not-inside']);
	});

	it('judges containment by bounds: exact for a box, generous for a round holder', () => {
		// The corner of a cylinder's bounds is outside the cylinder. A small solid there is accepted,
		// which is the stated limit of the check: every holder in use is a box.
		const drum = feature('drum', 'drum', [cylinder('body', 'y', 0.4, 0.4, [0, 0, 0], 'casing')]);
		const corner = feature('pipe', 'pipe', [
			{ ...box('stub', [0.04, 0.04, 0.04], [0.17, 0, 0.17], 'heating-flow'), inside: 'drum' },
		]);
		expect(validateGlyphs([{ ...sound, features: [drum, corner] }])).toEqual([]);
	});
});

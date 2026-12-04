import { describe, expect, it } from 'vitest';
import { box, feature, type GlyphDefinition, glyphLibrary, indicator } from './glyph-definition.ts';
import { faceAppearance, GLYPH_LOOK, type GlyphLook, type LookedAt, UNIFORM_LOOK } from './glyph-look.ts';
import { poseOf } from './glyph-pose.ts';
import { svgPaths } from './svg-backend.ts';

const face = (stated: Partial<LookedAt>): LookedAt => ({
	tone: 'casing',
	relevance: 'subject',
	light: 70,
	flat: false,
	...stated,
});

describe('faceAppearance', () => {
	it('leaves every face as the kernel lit it in the uniform look', () => {
		for (const relevance of ['function', 'subject', 'support', 'context'] as const)
			expect(faceAppearance(face({ relevance, tone: 'wall' }), UNIFORM_LOOK)).toEqual({
				light: 70,
				wash: 0,
				opacity: 1,
			});
	});

	it('keeps technology solid and fully shaded in the standard look, and lets context recede', () => {
		expect(faceAppearance(face({ relevance: 'function' }), GLYPH_LOOK)).toEqual({ light: 70, wash: 0, opacity: 1 });
		expect(faceAppearance(face({ relevance: 'subject' }), GLYPH_LOOK)).toEqual({ light: 70, wash: 0, opacity: 1 });
		const ground = faceAppearance(face({ relevance: 'context', tone: 'ground' }), GLYPH_LOOK);
		expect(ground.opacity).toBeLessThan(0.5);
		expect(ground.wash).toBeGreaterThan(0);
		// Softer shading: a face turned from the light keeps more of its tone than on equipment.
		expect(ground.light).toBeGreaterThan(70);
	});

	it('ties receding to what a feature is in its glyph, never to its tone', () => {
		const wallAsSubject = faceAppearance(face({ relevance: 'subject', tone: 'wall' }), GLYPH_LOOK);
		const wallAsContext = faceAppearance(face({ relevance: 'context', tone: 'wall' }), GLYPH_LOOK);
		expect(wallAsSubject.opacity).toBe(1);
		expect(wallAsContext.opacity).toBeLessThan(1);
	});

	it('states an opacity per context tone where the look has one', () => {
		const look: GlyphLook = { ...GLYPH_LOOK, contextTones: { groundwater: { opacity: 0.5 }, wall: { opacity: 0.1 } } };
		expect(faceAppearance(face({ relevance: 'context', tone: 'groundwater' }), look).opacity).toBe(0.5);
		expect(faceAppearance(face({ relevance: 'context', tone: 'wall' }), look).opacity).toBe(0.1);
		expect(faceAppearance(face({ relevance: 'context', tone: 'floor' }), look).opacity).toBe(
			look.relevance.context.opacity,
		);
	});

	it('never shades an indicator, whatever the contrast', () => {
		const harsh: GlyphLook = {
			...UNIFORM_LOOK,
			relevance: { ...UNIFORM_LOOK.relevance, function: { opacity: 1, wash: 0, contrast: 1.4 } },
		};
		expect(faceAppearance(face({ relevance: 'function', flat: true, light: 100 }), harsh).light).toBe(100);
		expect(faceAppearance(face({ relevance: 'function', light: 70 }), harsh).light).toBe(58);
	});

	it('moves from one relevance to the next continuously mid-transition', () => {
		const becoming = (share: number) =>
			faceAppearance(
				face({ relevance: 'context', tone: 'ground', leaving: { tone: 'ground', relevance: 'subject', share } }),
				GLYPH_LOOK,
			).opacity;
		expect(becoming(1)).toBe(1);
		expect(becoming(0.5)).toBeGreaterThan(becoming(0));
		expect(becoming(0.5)).toBeLessThan(1);
	});

	it('fades a solid that is arriving by its presence', () => {
		const settled = faceAppearance(face({ relevance: 'context', tone: 'ground' }), GLYPH_LOOK).opacity;
		expect(
			faceAppearance(face({ relevance: 'context', tone: 'ground', presence: 0.5 }), GLYPH_LOOK).opacity,
		).toBeCloseTo(settled / 2, 2);
	});
});

describe('relevance in a pose', () => {
	const glyph: GlyphDefinition = {
		id: 'unit',
		level: 'G1',
		intent: 'a unit on the ground with a flow',
		features: [
			feature('housing', 'housing', [box('shell', [0.3, 0.3, 0.3], [0, 0.2, 0], 'casing')]),
			feature('ground', 'ground', [box('slab', [0.6, 0.04, 0.6], [0, 0, 0], 'ground')], { relevance: 'context' }),
			indicator('flow', 'flow', [box('arrow', [0.1, 0.01, 0.1], [0, 0.4, 0], 'air')]),
			feature('seam', 'seam', [box('line', [0.01, 0.2, 0.006], [0, 0.2, 0.153], 'trim')], { detail: true }),
		],
	};
	const special: GlyphDefinition = {
		id: 'site',
		level: 'G2',
		from: 'unit',
		intent: 'the same, about the ground',
		features: [feature('ground', 'ground', [box('slab', [0.6, 0.04, 0.6], [0, 0, 0], 'ground')])],
	};
	const library = glyphLibrary([glyph, special]);
	const relevanceOf = (id: string, key: string) =>
		poseOf(library, id).solids.find((solid) => solid.key === key)?.relevance;

	it('is the subject unless stated, and function for an indicator', () => {
		expect(relevanceOf('unit', 'housing/shell')).toBe('subject');
		expect(relevanceOf('unit', 'ground/slab')).toBe('context');
		expect(relevanceOf('unit', 'flow/arrow')).toBe('function');
	});

	it('can be restated by a glyph in which the same feature matters differently', () => {
		expect(relevanceOf('site', 'ground/slab')).toBe('subject');
	});

	it('leaves detail out of a compact pose and nothing else', () => {
		const full = poseOf(library, 'unit').solids.map((solid) => solid.key);
		const compact = poseOf(library, 'unit', { compact: true }).solids.map((solid) => solid.key);
		expect(compact).toEqual(full.filter((key) => key !== 'seam/line'));
	});

	it('reaches the SVG backend as an opacity on the paths of a context feature only', () => {
		const paths = svgPaths(poseOf(library, 'unit'));
		expect(paths.filter((path) => path.opacity < 1).every((path) => path.feature === 'ground')).toBe(true);
		expect(paths.some((path) => path.feature === 'ground')).toBe(true);
		expect(svgPaths(poseOf(library, 'unit'), UNIFORM_LOOK).every((path) => path.opacity === 1 && path.wash === 0)).toBe(
			true,
		);
	});
});

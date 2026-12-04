import { describe, expect, it } from 'vitest';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { box, feature, type GlyphDefinition, type GlyphTone, glyphLibrary, indicator } from './glyph-definition.ts';
import { facesOf } from './glyph-faces.ts';
import { UNIFORM_LOOK } from './glyph-look.ts';
import { poseOf } from './glyph-pose.ts';
import { glyphVertices } from './glyph-vertices.ts';

const small: GlyphDefinition = {
	id: 'small',
	level: 'G1',
	intent: 'one box',
	features: [feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')])],
};
const large: GlyphDefinition = {
	id: 'large',
	level: 'G1',
	intent: 'a box and a flat indicator',
	features: [
		feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')]),
		indicator('flow', 'flow', [box('arrow', [0.1, 0.01, 0.1], [0, 0.3, 0], 'brine')]),
	],
};
const library = glyphLibrary([small, large]);
const tones = new Proxy({} as Record<GlyphTone, Vec3>, { get: () => [0.5, 0.5, 0.5] as Vec3 });
const palette = { tones, shade: [0, 0, 0] as Vec3, wash: [1, 1, 1] as Vec3 };

describe('glyphVertices', () => {
	it('states nine numbers per triangle', () => {
		const vertices = glyphVertices(poseOf(library, 'small'), palette);
		expect(vertices.triangles).toBe(12);
		expect(vertices.positions.length).toBeGreaterThanOrEqual(12 * 9);
	});

	it('writes into the arrays it is handed when they are large enough', () => {
		const first = glyphVertices(poseOf(library, 'large'), palette);
		const again = glyphVertices(poseOf(library, 'small'), palette, undefined, first);
		expect(again.positions).toBe(first.positions);
		expect(again.colors).toBe(first.colors);
		expect(again.triangles).toBe(12);
	});

	it('returns larger arrays, with room to spare, when the pose has outgrown them', () => {
		const first = glyphVertices(poseOf(library, 'small'), palette);
		const tight = { ...first, positions: first.positions.slice(0, 12 * 9), colors: first.colors.slice(0, 12 * 12) };
		const grown = glyphVertices(poseOf(library, 'large'), palette, undefined, tight);
		expect(grown.positions).not.toBe(tight.positions);
		expect(grown.positions.length).toBeGreaterThan(grown.triangles * 9);
	});
});

describe('indicators', () => {
	it('are drawn flat: every face of an indicator in full light, whatever way it faces', () => {
		const pose = poseOf(library, 'large');
		const lights = (key: string) =>
			new Set(
				facesOf(pose)
					.filter((face) => pose.solids[face.solid].key === key)
					.map((face) => face.light),
			);
		expect([...lights('flow/arrow')]).toEqual([100]);
		expect(lights('housing/shell').size).toBeGreaterThan(1);
	});

	it('puts solid triangles first and see-through ones after them, back to front', () => {
		const layered: GlyphDefinition = {
			id: 'layered',
			level: 'G1',
			intent: 'a box between two see-through slabs',
			features: [
				feature('near', 'ground', [box('slab', [0.4, 0.02, 0.4], [0, 0.12, 0], 'ground')], { relevance: 'context' }),
				feature('housing', 'housing', [box('shell', [0.2, 0.1, 0.2], [0, 0, 0], 'casing')]),
				feature('far', 'ground', [box('slab', [0.4, 0.02, 0.4], [0, -0.12, 0], 'ground')], { relevance: 'context' }),
			],
		};
		const vertices = glyphVertices(poseOf(glyphLibrary([layered]), 'layered'), palette);
		expect(vertices.triangles).toBe(36);
		expect(vertices.solidTriangles).toBe(12);
		const opacity = (triangle: number) => vertices.colors[triangle * 12 + 3];
		const height = (triangle: number) => Math.sign(vertices.positions[triangle * 9 + 1]);
		expect(opacity(0)).toBe(1);
		expect(opacity(12)).toBeLessThan(1);
		// Seen from above, the lower slab is behind the upper one.
		expect(height(12)).toBe(-1);
		expect(height(35)).toBe(1);
	});

	it('draws everything solid, in one range, in the uniform look', () => {
		const pose = poseOf(
			glyphLibrary([
				{
					...small,
					features: [
						feature('ground', 'ground', [box('slab', [0.4, 0.02, 0.4], [0, 0, 0], 'ground')], { relevance: 'context' }),
					],
				},
			]),
			'small',
		);
		expect(glyphVertices(pose, palette, UNIFORM_LOOK).solidTriangles).toBe(12);
		expect(glyphVertices(pose, palette).solidTriangles).toBe(0);
	});
});

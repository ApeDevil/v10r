import { describe, expect, it } from 'vitest';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { box, feature, type GlyphDefinition, type GlyphTone, glyphLibrary, indicator } from './glyph-definition.ts';
import { facesOf } from './glyph-faces.ts';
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
const shade: Vec3 = [0, 0, 0];

describe('glyphVertices', () => {
	it('states nine numbers per triangle', () => {
		const vertices = glyphVertices(poseOf(library, 'small'), tones, shade);
		expect(vertices.triangles).toBe(12);
		expect(vertices.positions.length).toBeGreaterThanOrEqual(12 * 9);
	});

	it('writes into the arrays it is handed when they are large enough', () => {
		const first = glyphVertices(poseOf(library, 'large'), tones, shade);
		const again = glyphVertices(poseOf(library, 'small'), tones, shade, first);
		expect(again.positions).toBe(first.positions);
		expect(again.colors).toBe(first.colors);
		expect(again.triangles).toBe(12);
	});

	it('returns larger arrays, with room to spare, when the pose has outgrown them', () => {
		const first = glyphVertices(poseOf(library, 'small'), tones, shade);
		const tight = { ...first, positions: first.positions.slice(0, 12 * 9), colors: first.colors.slice(0, 12 * 9) };
		const grown = glyphVertices(poseOf(library, 'large'), tones, shade, tight);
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
});

import { describe, expect, it } from 'vitest';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { box, cylinder, feature, type GlyphDefinition, glyphLibrary } from './glyph-definition.ts';
import { CYLINDER_SIDES, facesOf, triangleCount } from './glyph-faces.ts';
import { poseOf } from './glyph-pose.ts';
import { faceLight } from './glyph-shading.ts';

const sample: GlyphDefinition = {
	id: 'sample',
	level: 'G1',
	intent: 'one of each solid on each axis',
	features: [
		feature('solids', 'solids', [
			box('box', [0.2, 0.3, 0.1], [0, 0, 0], 'casing'),
			cylinder('x', 'x', 0.1, 0.2, [0.3, 0, 0], 'trim'),
			cylinder('y', 'y', 0.1, 0.2, [0, 0.3, 0], 'trim'),
			cylinder('z', 'z', 0.1, 0.2, [0, 0, 0.3], 'trim'),
		]),
	],
};
const pose = poseOf(glyphLibrary([sample]), 'sample');
const faces = facesOf(pose);

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe('facesOf', () => {
	it('winds every face counter-clockwise around its stated outward normal', () => {
		for (const face of faces) {
			const turn = cross(minus(face.points[1], face.points[0]), minus(face.points[2], face.points[0]));
			expect(dot(turn, face.normal)).toBeGreaterThan(0);
		}
	});

	it('points every normal away from its solid', () => {
		for (const face of faces) {
			const centre = pose.solids[face.solid].at;
			const middle = face.points.reduce<Vec3>(
				(sum, point) => [sum[0] + point[0], sum[1] + point[1], sum[2] + point[2]],
				[0, 0, 0],
			);
			const outward = minus(
				[middle[0] / face.points.length, middle[1] / face.points.length, middle[2] / face.points.length],
				centre,
			);
			expect(dot(outward, face.normal)).toBeGreaterThan(0);
		}
	});

	it('counts 12 triangles for a box and 4 per side for a cylinder', () => {
		expect(triangleCount(faces)).toBe(12 + 3 * (4 * CYLINDER_SIDES - 4));
	});
});

describe('faceLight', () => {
	it('is a whole percent between 0 and 100, brightest on top', () => {
		for (const face of faces) {
			const light = faceLight(face.normal);
			expect(Number.isInteger(light)).toBe(true);
			expect(light).toBeGreaterThanOrEqual(0);
			expect(light).toBeLessThanOrEqual(100);
		}
		expect(faceLight([0, 1, 0])).toBeGreaterThan(faceLight([0, 0, 1]));
		expect(faceLight([0, 0, 1])).toBeGreaterThan(faceLight([1, 0, 0]));
	});
});

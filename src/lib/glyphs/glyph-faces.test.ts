import { describe, expect, it } from 'vitest';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import {
	box,
	chamfered,
	cylinder,
	feature,
	type GlyphDefinition,
	glyphLibrary,
	type ProfilePoint,
	prism,
} from './glyph-definition.ts';

const TRIANGLE: ProfilePoint[] = [
	[1, 0],
	[-1, 1],
	[-1, -1],
];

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

describe('a prism', () => {
	const wedge: GlyphDefinition = {
		id: 'wedge',
		level: 'G1',
		intent: 'a chamfered housing and a triangular head on each axis',
		features: [
			feature('solids', 'solids', [
				chamfered('shell', 'y', 0.03, [0.3, 0.4, 0.2], [0, 0, 0], 'casing'),
				prism('x', 'x', TRIANGLE, [0.01, 0.1, 0.1], [0.4, 0, 0], 'air'),
				prism('y', 'y', TRIANGLE, [0.1, 0.01, 0.1], [0, 0.4, 0], 'air'),
				prism('z', 'z', TRIANGLE, [0.1, 0.1, 0.01], [0, 0, 0.4], 'air'),
			]),
		],
	};
	const wedgePose = poseOf(glyphLibrary([wedge]), 'wedge');
	const wedgeFaces = facesOf(wedgePose);

	it('has two caps and one side per edge of its outline', () => {
		expect(wedgeFaces.filter((face) => face.solid === 0)).toHaveLength(2 + 8);
		expect(wedgeFaces.filter((face) => face.solid === 1)).toHaveLength(2 + 3);
		// Caps of n corners are n − 2 triangles each, sides two each.
		expect(triangleCount(wedgeFaces.filter((face) => face.solid === 0))).toBe(2 * 6 + 8 * 2);
	});

	it('winds every face counter-clockwise seen from outside, on every axis', () => {
		for (const face of wedgeFaces) {
			const winding = cross(minus(face.points[1], face.points[0]), minus(face.points[2], face.points[0]));
			expect(dot(winding, face.normal), `solid ${face.solid}`).toBeGreaterThan(0);
			expect(Math.hypot(...face.normal)).toBeCloseTo(1, 6);
		}
	});

	it('stays inside the box its size states', () => {
		for (const face of wedgeFaces) {
			const solid = wedgePose.solids[face.solid];
			for (const point of face.points)
				for (const axis of [0, 1, 2])
					expect(Math.abs(point[axis] - solid.at[axis])).toBeLessThanOrEqual(solid.extent[axis] / 2 + 1e-9);
		}
	});

	it('lights a cut edge as a face of its own: turned more to the light than either face it joins', () => {
		const lights = wedgeFaces.filter((face) => face.solid === 0).map((face) => face.light);
		const [front, right, top] = [faceLight([0, 0, 1]), faceLight([1, 0, 0]), faceLight([0, 1, 0])];
		expect(lights.some((light) => light > Math.max(front, right) && light < top)).toBe(true);
	});
});

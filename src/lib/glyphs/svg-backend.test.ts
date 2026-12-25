import { describe, expect, it } from 'vitest';
import { box, cylinder, feature, type GlyphDefinition, type GlyphSolid, glyphLibrary } from './glyph-definition.ts';
import { facesOf } from './glyph-faces.ts';
import { poseOf } from './glyph-pose.ts';
import { blendPoses } from './glyph-transition.ts';
import { facesCamera, projectPoint } from './isometric-projection.ts';
import { SVG_UNITS, svgPaths } from './svg-backend.ts';

const pose = poseOf(
	glyphLibrary([
		{
			id: 'unit',
			level: 'G1',
			intent: 'solids whose corners fall on either side of the origin and of a whole unit',
			features: [
				feature('housing', 'housing', [box('shell', [0.4137, 0.0061, 0.3], [-0.013, 0.2071, 0.1], 'casing')]),
				feature('fan', 'fan', [cylinder('disc', 'z', 0.1234, 0.05, [0.2, -0.3, 0.0077], 'air')]),
			],
		},
	]),
	'unit',
);
const turned = { solids: pose.solids.map((solid) => ({ ...solid, yaw: { about: [0, 0] as const, angle: 0.3 } })) };

/** The corners a path's text leads to, walking its steps from its start. */
function cornersOf(outline: string): [number, number][] {
	const [start, ...steps] = outline.split('l').map((pair) => pair.split(' ').map(Number) as [number, number]);
	return steps.reduce<[number, number][]>(
		(corners, [dx, dy]) => {
			const [x, y] = corners[corners.length - 1];
			corners.push([x + dx, y + dy]);
			return corners;
		},
		[start],
	);
}

describe('svgPaths', () => {
	it('walks to every corner of the faces it draws, within half a tenth of a picture unit', () => {
		const written = svgPaths(pose)
			.flatMap((path) => path.d.split('z').filter(Boolean))
			.flatMap((outline) => cornersOf(outline.slice(1)));
		const corners = facesOf(pose, facesCamera).flatMap((face) =>
			face.points.map((point) => projectPoint(point).map((value) => value * SVG_UNITS)),
		);
		expect(written).toHaveLength(corners.length);
		for (const [x, y] of corners)
			expect(written.some(([wx, wy]) => Math.abs(wx - x) <= 0.05 + 1e-6 && Math.abs(wy - y) <= 0.05 + 1e-6)).toBe(true);
	});

	it('writes every number in its shortest form', () => {
		for (const { d } of svgPaths(pose))
			for (const number of d.match(/-?[\d.]+/g) ?? []) expect(number).toBe(String(Number(number)));
	});
});

describe('facesOf with a filter', () => {
	it('keeps exactly the faces whose normal passes, turned glyphs included', () => {
		for (const each of [pose, turned]) {
			const kept = facesOf(each, facesCamera);
			expect(kept).toEqual(facesOf(each).filter((face) => facesCamera(face.normal)));
			expect(kept.length).toBeLessThan(facesOf(each).length);
		}
	});
});

describe('path keys', () => {
	const shape = (id: string, solid: GlyphSolid): GlyphDefinition => ({
		id,
		level: 'G1',
		intent: 'one part on a housing',
		features: [
			feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')]),
			feature('part', 'part', [solid]),
		],
	});
	const library = glyphLibrary([
		shape('behind', box('solid', [0.1, 0.1, 0.1], [-0.3, 0, 0], 'air')),
		shape('before', box('solid', [0.1, 0.1, 0.1], [0.3, 0, 0], 'air')),
		shape('round', cylinder('solid', 'y', 0.1, 0.1, [0.3, 0, 0], 'air')),
	]);
	const keysOf = (from: string, to: string, t: number) =>
		svgPaths(blendPoses(poseOf(library, from), poseOf(library, to), t)).map((path) => path.key);

	it('stay with their solid when the paint order changes', () => {
		const [start, end] = [keysOf('behind', 'before', 0), keysOf('behind', 'before', 1)];
		expect(end).not.toEqual(start);
		expect([...end].sort()).toEqual([...start].sort());
	});

	it('are unique while one shape turns into another', () => {
		const keys = keysOf('before', 'round', 0.5);
		expect(new Set(keys).size).toBe(keys.length);
		expect(keys.length).toBeGreaterThan(keysOf('before', 'round', 0).length);
	});
});

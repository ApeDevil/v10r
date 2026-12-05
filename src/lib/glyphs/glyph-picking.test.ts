import { describe, expect, it } from 'vitest';
import { box, feature, glyphLibrary } from './glyph-definition.ts';
import { featureAt, turnedPoint } from './glyph-picking.ts';
import { poseOf } from './glyph-pose.ts';
import { projectPoint } from './isometric-projection.ts';
import { SVG_UNITS } from './svg-backend.ts';

const library = glyphLibrary([
	{
		id: 'pair',
		level: 'G1',
		intent: 'Two boxes, one in front of the other along the view.',
		features: [
			feature('back', 'back', [box('block', [0.2, 0.2, 0.2], [-0.15, -0.3, -0.15], 'casing')]),
			feature('front', 'front', [box('block', [0.2, 0.2, 0.2], [0.15, 0, 0.15], 'trim')]),
			feature('aside', 'aside', [box('block', [0.1, 0.1, 0.1], [0.3, 0.3, -0.3], 'air')]),
		],
	},
]);
const pose = poseOf(library, 'pair');
/** Where a point of the cell lands in the picture, in picture units. */
const seen = (point: [number, number, number], turn = 0): [number, number] =>
	projectPoint(turnedPoint(point, turn)).map((value) => value * SVG_UNITS) as [number, number];

describe('featureAt', () => {
	it('names the feature under a point, and the nearer one where two overlap', () => {
		expect(featureAt(pose, seen([0.3, 0.3, -0.3]))).toBe('aside');
		// The line of sight through the front box's centre passes the back box's centre too.
		expect(featureAt(pose, seen([0.15, 0, 0.15]))).toBe('front');
		expect(featureAt(pose, [0, -60])).toBeUndefined();
	});

	it('follows a turn of the 3D view', () => {
		const turn = Math.PI / 2;
		expect(featureAt(pose, seen([0.3, 0.3, -0.3], turn), turn)).toBe('aside');
		expect(featureAt(pose, seen([0.3, 0.3, -0.3], turn), 0)).not.toBe('aside');
	});

	it('lets a tap through a see-through solid to what is behind it', () => {
		const faded = {
			...pose,
			solids: pose.solids.map((solid) => (solid.feature === 'front' ? { ...solid, presence: 0.14 } : solid)),
		};
		expect(featureAt(faded, seen([0.15, 0, 0.15]))).toBe('back');
	});
});

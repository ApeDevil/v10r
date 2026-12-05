import { describe, expect, it } from 'vitest';
import { box, feature, glyphLibrary } from './glyph-definition.ts';
import { heldBack, movedApart } from './glyph-emphasis.ts';
import { poseOf } from './glyph-pose.ts';

const library = glyphLibrary([
	{
		id: 'pair',
		level: 'G1',
		intent: 'Two boxes.',
		features: [
			feature('left', 'left', [box('a', [0.1, 0.1, 0.1], [-0.2, 0, 0], 'casing')]),
			feature('right', 'right', [box('b', [0.1, 0.1, 0.1], [0.2, 0, 0], 'trim')]),
		],
	},
]);
const pose = poseOf(library, 'pair');

describe('heldBack', () => {
	it('returns the pose itself when nothing is held back', () => {
		expect(heldBack(pose, () => 1)).toBe(pose);
	});

	it('multiplies the presence a solid already has, and leaves the others alone', () => {
		const faded = { ...pose, solids: pose.solids.map((solid) => ({ ...solid, presence: 0.5 })) };
		const held = heldBack(faded, (solid) => (solid.feature === 'left' ? 0.4 : 1));
		expect(held.solids.map((solid) => solid.presence)).toEqual([0.2, 0.5]);
		expect(held.solids[1]).toBe(faded.solids[1]);
	});

	it('keeps a share inside 0 to 1', () => {
		expect(heldBack(pose, () => -3).solids.every((solid) => solid.presence === 0)).toBe(true);
		expect(heldBack(pose, () => 7)).toBe(pose);
	});
});

describe('movedApart', () => {
	it('returns the pose itself when nothing moves', () => {
		expect(movedApart(pose, () => undefined)).toBe(pose);
		expect(movedApart(pose, () => [0, 0, 0])).toBe(pose);
	});

	it('moves a solid and keeps its key, shape and size', () => {
		const moved = movedApart(pose, (solid) => (solid.feature === 'right' ? [0.1, 0.2, -0.3] : undefined));
		expect(moved.solids[0]).toBe(pose.solids[0]);
		expect(moved.solids[1].at).toEqual([0.2 + 0.1, 0.2, -0.3]);
		expect({ ...moved.solids[1], at: pose.solids[1].at }).toEqual(pose.solids[1]);
	});
});

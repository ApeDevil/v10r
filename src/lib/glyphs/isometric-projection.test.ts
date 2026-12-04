import { describe, expect, it } from 'vitest';
import type { GlyphPose, PoseSolid } from './glyph-pose.ts';
import { paintOrder, pictureOffset, projectPoint } from './isometric-projection.ts';

const solid = (key: string, extent: PoseSolid['extent'], at: PoseSolid['at']): PoseSolid => ({
	key,
	feature: key,
	shape: 'box',
	axis: 'y',
	extent,
	at,
	tone: 'casing',
	relevance: 'subject',
});

describe('paintOrder', () => {
	it('paints a small solid on a large face after the large solid, whichever is listed first', () => {
		const housing = solid('housing', [0.6, 0.6, 0.4], [0, 0, 0]);
		const fan = solid('fan', [0.2, 0.2, 0.04], [0, 0, 0.22]);
		for (const pose of [{ solids: [housing, fan] }, { solids: [fan, housing] }] satisfies GlyphPose[]) {
			const { order, unordered } = paintOrder(pose);
			expect(order.map((index) => pose.solids[index].key)).toEqual(['housing', 'fan']);
			expect(unordered).toBe(0);
		}
	});

	it('counts a pair that passes through each other as unordered and still returns every solid once', () => {
		const pose: GlyphPose = {
			solids: [solid('a', [0.4, 0.4, 0.4], [0, 0, 0]), solid('b', [0.4, 0.4, 0.4], [0.1, 0, 0])],
		};
		const { order, unordered } = paintOrder(pose);
		expect(unordered).toBe(1);
		expect([...order].sort()).toEqual([0, 1]);
	});

	it('paints a solid stated to lie inside another before it, whichever is listed first', () => {
		const wall = solid('wall', [0.1, 0.4, 0.4], [0, 0, 0]);
		const crossing: PoseSolid = { ...solid('crossing', [0.1, 0.05, 0.05], [0, 0, 0]), inside: 'wall' };
		for (const pose of [{ solids: [wall, crossing] }, { solids: [crossing, wall] }] satisfies GlyphPose[]) {
			const { order, unordered } = paintOrder(pose);
			expect(order.map((index) => pose.solids[index].key)).toEqual(['crossing', 'wall']);
			expect(unordered).toBe(0);
		}
	});

	it('does not relate solids whose pictures do not overlap', () => {
		const pose: GlyphPose = {
			solids: [solid('a', [0.2, 0.2, 0.2], [-2, 0, 2]), solid('b', [0.2, 0.2, 0.2], [2, 0, -2])],
		};
		expect(paintOrder(pose)).toEqual({ order: [0, 1], unordered: 0 });
	});
});

describe('pictureOffset', () => {
	it('moves a point by exactly the asked picture distance', () => {
		const [x, y] = projectPoint(pictureOffset(1.5, -0.4));
		expect(x).toBeCloseTo(1.5);
		expect(y).toBeCloseTo(-0.4);
	});
});

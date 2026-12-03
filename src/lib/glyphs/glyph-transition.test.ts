import { describe, expect, it } from 'vitest';
import { box, cylinder, feature, type GlyphDefinition, glyphLibrary } from './glyph-definition.ts';
import { poseOf } from './glyph-pose.ts';
import { blendPoses, glyphCorrespondence, stage, type UnfoldPlan, unfoldFrame } from './glyph-transition.ts';
import { pictureOffset, projectPoint } from './isometric-projection.ts';

const parent: GlyphDefinition = {
	id: 'parent',
	level: 'G1',
	intent: 'parent',
	features: [
		feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')]),
		feature('control', 'control', [box('panel', [0.1, 0.1, 0.02], [0, 0, 0.21], 'trim')]),
	],
};
const child: GlyphDefinition = {
	id: 'child',
	level: 'G2',
	from: 'parent',
	intent: 'child',
	without: ['control'],
	features: [
		feature('housing', 'housing', [box('shell', [0.4, 0.6, 0.4], [0, 0.1, 0], 'casing')]),
		feature('fan', 'fan', [cylinder('rotor', 'z', 0.2, 0.02, [0, 0.1, 0.21], 'trim')]),
	],
};
const system: GlyphDefinition = {
	id: 'system',
	level: 'G3',
	intent: 'system',
	members: [{ id: 'unit', glyph: 'child', at: [0.2, 0, 0], scale: 0.5 }],
};
const library = glyphLibrary([parent, child, system]);
const [from, to] = [poseOf(library, 'parent'), poseOf(library, 'child')];

describe('stage', () => {
	it('is 0 before its window, 1 after it and eased inside it', () => {
		expect(stage(0.1, 0.2, 0.6)).toBe(0);
		expect(stage(0.9, 0.2, 0.6)).toBe(1);
		expect(stage(0.4, 0.2, 0.6)).toBeCloseTo(0.5);
		expect(stage(0.3, 0.2, 0.6)).toBeLessThan(0.25);
	});
});

describe('blendPoses', () => {
	it('is the source at 0 and the target at 1', () => {
		expect(
			blendPoses(from, to, 0)
				.solids.map((solid) => solid.key)
				.sort(),
		).toEqual(from.solids.map((solid) => solid.key).sort());
		expect(blendPoses(from, to, 1)).toEqual(to);
	});

	it('reshapes a solid both poses share, reveals a new one and conceals a removed one', () => {
		const middle = new Map(blendPoses(from, to, 0.5).solids.map((solid) => [solid.key, solid]));
		expect(middle.get('housing/shell')?.extent[1]).toBeCloseTo(0.5);
		expect(middle.get('fan/rotor')?.extent[0]).toBeCloseTo(0.1);
		expect(middle.get('control/panel')?.extent[0]).toBeCloseTo(0.05);
	});

	it('is the same pose from either direction, so a collapse retraces the unfold', () => {
		const forward = new Map(blendPoses(from, to, 0.3).solids.map((solid) => [solid.key, solid]));
		for (const solid of blendPoses(to, from, 0.7).solids) {
			const twin = forward.get(solid.key);
			expect(twin).toBeDefined();
			for (const axis of [0, 1, 2]) {
				expect(solid.extent[axis]).toBeCloseTo(twin?.extent[axis] ?? Number.NaN);
				expect(solid.at[axis]).toBeCloseTo(twin?.at[axis] ?? Number.NaN);
			}
		}
	});
});

describe('glyphCorrespondence', () => {
	it('lets a unit continue as the member of a system that places it, and back', () => {
		expect(glyphCorrespondence(library, 'child', 'system')('unit/housing/shell')).toBe('housing/shell');
		expect(glyphCorrespondence(library, 'system', 'child')('housing/shell')).toBe('unit/housing/shell');
		expect(glyphCorrespondence(library, 'parent', 'child')('housing/shell')).toBe('housing/shell');
	});
});

describe('unfoldFrame', () => {
	const plan: UnfoldPlan = {
		parent: { pose: from, slot: { origin: [0, 0, 0], scale: 1 } },
		children: [-1, 1].map((side) => ({ pose: to, slot: { origin: pictureOffset(side, 0), scale: 1 } })),
		recede: { origin: pictureOffset(0, -1), scale: 0.3 },
	};

	it('draws the parent alone at 0 and exactly the children at 1', () => {
		expect(unfoldFrame(plan, 0).solids).toHaveLength(from.solids.length);
		const end = unfoldFrame(plan, 1).solids;
		expect(end).toHaveLength(2 * to.solids.length);
		expect(end.filter((solid) => solid.key.startsWith('recede:'))).toEqual([]);
	});

	it('stands overlapping copies at different depths without moving their pictures, and flat again at the end', () => {
		const [first, second] = ['0:housing/shell', '1:housing/shell'].map((key) =>
			unfoldFrame(plan, 0.05).solids.find((solid) => solid.key === key),
		);
		expect((second?.at[1] ?? 0) - (first?.at[1] ?? 0)).toBeGreaterThan(1);
		const end = unfoldFrame(plan, 1).solids;
		expect(end.find((solid) => solid.key === '1:housing/shell')?.at[1]).toBeCloseTo(
			end.find((solid) => solid.key === '0:housing/shell')?.at[1] ?? Number.NaN,
		);
	});

	it('is a pure function of the plan and t: any moment can be asked for in any order', () => {
		const asked = [0.7, 0.2, 0.7].map((t) => JSON.stringify(unfoldFrame(plan, t)));
		expect(asked[0]).toBe(asked[2]);
		expect(asked[0]).not.toBe(asked[1]);
	});

	it('keeps every solid a positive, finite size at every moment', () => {
		for (let step = 0; step <= 100; step++)
			for (const solid of unfoldFrame(plan, step / 100).solids)
				for (const value of [...solid.extent, ...solid.at]) expect(Number.isFinite(value)).toBe(true);
	});

	it('moves no solid by a jump in the picture between neighbouring moments', () => {
		let before = new Map(unfoldFrame(plan, 0.01).solids.map((solid) => [solid.key, solid]));
		for (let step = 2; step <= 100; step++) {
			const now = new Map(unfoldFrame(plan, step / 100).solids.map((solid) => [solid.key, solid]));
			for (const [key, solid] of now) {
				const earlier = before.get(key);
				if (!earlier) continue;
				const [here, there] = [projectPoint(solid.at), projectPoint(earlier.at)];
				expect(Math.hypot(here[0] - there[0], here[1] - there[1])).toBeLessThan(0.05);
			}
			before = now;
		}
	});
});

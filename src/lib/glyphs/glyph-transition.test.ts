import { describe, expect, it } from 'vitest';
import { box, chamfered, cylinder, feature, type GlyphDefinition, glyphLibrary } from './glyph-definition.ts';
import { poseOf } from './glyph-pose.ts';
import {
	blendPoses,
	type GlyphLayout,
	glyphCorrespondence,
	layoutFrame,
	layoutPose,
	stage,
} from './glyph-transition.ts';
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

	it('hands on a solid that is the same in both poses as the object it is', () => {
		const target = { solids: from.solids.map((solid) => ({ ...solid })) };
		for (const t of [0, 0.3, 1])
			expect(blendPoses(from, target, t).solids.every((solid, index) => solid === target.solids[index])).toBe(true);
	});

	it('reshapes a solid both poses share, reveals a new one and conceals a removed one', () => {
		const middle = new Map(blendPoses(from, to, 0.5).solids.map((solid) => [solid.key, solid]));
		expect(middle.get('housing/shell')?.extent[1]).toBeCloseTo(0.5);
		// What only one pose has fades where it lies, at its own size: nothing grows or shrinks.
		expect(middle.get('fan/rotor')?.extent[0]).toBeCloseTo(0.2);
		expect(middle.get('fan/rotor')?.presence).toBe(0.5);
		expect(middle.get('control/panel')?.extent[0]).toBeCloseTo(0.1);
		expect(middle.get('control/panel')?.presence).toBe(0.5);
		expect(middle.get('housing/shell')?.presence).toBeUndefined();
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

describe('layoutFrame', () => {
	const before: GlyphLayout = { items: [{ key: 'parent', pose: from, slot: { origin: [0, 0, 0], scale: 1 } }] };
	const after: GlyphLayout = {
		items: [
			{ key: 'parent', pose: from, slot: { origin: pictureOffset(0, -1), scale: 0.3 } },
			...['a', 'b'].map((key, index) => ({
				key,
				pose: to,
				slot: { origin: pictureOffset(index * 2 - 1, 0), scale: 1 },
				emerges: { from: 'parent' },
			})),
		],
	};
	const solidAt = (t: number, key: string, a = before, b = after) =>
		layoutFrame(a, b, t).solids.find((solid) => solid.key === key);

	it('draws exactly the old layout at 0 and exactly the new one at 1', () => {
		expect(layoutFrame(before, after, 0)).toEqual(layoutPose(before));
		expect(layoutFrame(before, after, 1)).toEqual(layoutPose(after));
		expect(layoutPose(after).solids).toHaveLength(from.solids.length + 2 * to.solids.length);
	});

	it('keys every solid by its item, so two copies of one glyph never share a key', () => {
		const keys = layoutFrame(before, after, 0.5).solids.map((solid) => solid.key);
		expect(new Set(keys).size).toBe(keys.length);
		expect(keys).toContain('a|housing/shell');
	});

	it('stands overlapping copies at different depths without moving their pictures, and flat again at the end', () => {
		const [first, second] = ['a|housing/shell', 'b|housing/shell'].map((key) => solidAt(0.05, key));
		expect((second?.at[1] ?? 0) - (first?.at[1] ?? 0)).toBeGreaterThan(1);
		expect(solidAt(1, 'b|housing/shell')?.at[1]).toBeCloseTo(solidAt(1, 'a|housing/shell')?.at[1] ?? Number.NaN);
	});

	it('carries the item the others unfold from into its new slot: the same solids, receding', () => {
		const [start, midway, end] = [0, 0.5, 1].map((t) => solidAt(t, 'parent|housing/shell'));
		expect(start?.extent[0]).toBeGreaterThan(midway?.extent[0] ?? Number.NaN);
		expect(midway?.extent[0]).toBeGreaterThan(end?.extent[0] ?? Number.NaN);
	});

	it('collapses as the unfold sampled backwards, so reversing mid-flight continues from the same picture', () => {
		for (const t of [0.125, 0.25, 0.5, 0.75])
			expect(layoutFrame(after, before, 1 - t)).toEqual(layoutFrame(before, after, t));
	});

	it('reveals an item with nothing to emerge from, and conceals one nothing emerges from', () => {
		const other: GlyphLayout = { items: [{ key: 'other', pose: to, slot: { origin: [0, 0, 0], scale: 1 } }] };
		const early = layoutFrame(before, other, 0.1).solids.map((solid) => solid.key);
		expect(early.some((key) => key.startsWith('parent|'))).toBe(true);
		expect(early.some((key) => key.startsWith('other|'))).toBe(false);
		const late = layoutFrame(before, other, 0.9).solids.map((solid) => solid.key);
		expect(late.some((key) => key.startsWith('parent|'))).toBe(false);
		expect(late.some((key) => key.startsWith('other|'))).toBe(true);
	});

	it('is a pure function of the layouts and t: any moment can be asked for in any order', () => {
		const asked = [0.7, 0.2, 0.7].map((t) => JSON.stringify(layoutFrame(before, after, t)));
		expect(asked[0]).toBe(asked[2]);
		expect(asked[0]).not.toBe(asked[1]);
	});

	it('keeps every solid a positive, finite size at every moment', () => {
		for (let step = 0; step <= 100; step++)
			for (const solid of layoutFrame(before, after, step / 100).solids) {
				for (const value of [...solid.extent, ...solid.at]) expect(Number.isFinite(value)).toBe(true);
				for (const value of solid.extent) expect(value).toBeGreaterThan(0);
			}
	});

	it('moves no solid by a jump in the picture between neighbouring moments', () => {
		let earlierFrame = new Map(layoutFrame(before, after, 0.01).solids.map((solid) => [solid.key, solid]));
		for (let step = 2; step <= 100; step++) {
			const now = new Map(layoutFrame(before, after, step / 100).solids.map((solid) => [solid.key, solid]));
			for (const [key, solid] of now) {
				const earlier = earlierFrame.get(key);
				if (!earlier) continue;
				const [here, there] = [projectPoint(solid.at), projectPoint(earlier.at)];
				expect(Math.hypot(here[0] - there[0], here[1] - there[1])).toBeLessThan(0.05);
			}
			earlierFrame = now;
		}
	});
});

describe('blendPoses tones', () => {
	it('mixes a changing tone continuously instead of switching it', () => {
		const recoloured = poseOf(
			glyphLibrary([
				{ ...parent, features: [feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'brine')])] },
			]),
			'parent',
		);
		const only = poseOf(
			glyphLibrary([{ ...parent, features: [parent.features?.[0] ?? feature('x', 'housing', [])] }]),
			'parent',
		);
		const midway = blendPoses(only, recoloured, 0.25).solids.find((solid) => solid.key === 'housing/shell');
		expect(midway?.tone).toBe('brine');
		expect(midway?.leaving).toEqual({ tone: 'casing', relevance: 'subject', share: 0.75 });
		expect(blendPoses(only, recoloured, 1).solids[0].leaving).toBeUndefined();
	});
});

describe('blendPoses and relevance', () => {
	const bare: GlyphDefinition = {
		id: 'bare',
		level: 'G1',
		intent: 'a housing',
		features: [feature('housing', 'housing', [chamfered('shell', 'y', 0.03, [0.3, 0.3, 0.3], [0, 0.2, 0], 'casing')])],
	};
	const grounded: GlyphDefinition = {
		id: 'grounded',
		level: 'G2',
		from: 'bare',
		intent: 'the housing, wider, on the ground, with a seam',
		features: [
			feature('housing', 'housing', [chamfered('shell', 'y', 0.03, [0.5, 0.3, 0.3], [0, 0.2, 0], 'casing')]),
			feature('ground', 'ground', [box('slab', [0.8, 0.04, 0.6], [0, 0, 0], 'ground')], { relevance: 'context' }),
			feature('seam', 'seam', [box('line', [0.01, 0.2, 0.006], [0, 0.2, 0.153], 'trim')], { detail: true }),
		],
	};
	const both = glyphLibrary([bare, grounded]);
	const midway = blendPoses(poseOf(both, 'bare'), poseOf(both, 'grounded'), 0.5);
	const solid = (key: string) => midway.solids.find((candidate) => candidate.key === key);

	it('fades what is new in where it lies, context and detail alike, while what is shared stays solid', () => {
		expect(solid('ground/slab')?.extent).toEqual([0.8, 0.04, 0.6]);
		expect(solid('ground/slab')?.presence).toBe(0.5);
		expect(solid('seam/line')?.extent[1]).toBeCloseTo(0.2, 9);
		expect(solid('seam/line')?.presence).toBe(0.5);
		expect(solid('housing/shell')?.presence).toBeUndefined();
	});

	it('reshapes a prism, outline included, instead of swapping it', () => {
		const shell = solid('housing/shell');
		expect(shell?.extent[0]).toBeCloseTo(0.4, 9);
		const [from, to] = ['bare', 'grounded'].map((id) => poseOf(both, id).solids[0].profile?.[2][0] ?? 0);
		expect(shell?.profile?.[2][0]).toBeCloseTo((from + to) / 2, 9);
	});
});

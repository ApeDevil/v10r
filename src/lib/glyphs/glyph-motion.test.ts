import { describe, expect, it } from 'vitest';
import { box, cylinder, feature, type GlyphDefinition, glyphLibrary, indicator, prism } from './glyph-definition.ts';
import { atDetail } from './glyph-detail.ts';
import { facesOf } from './glyph-faces.ts';
import { oscillated, oscillation, poseInMotion, restNear } from './glyph-motion.ts';
import { type GlyphPose, placePose, poseOf } from './glyph-pose.ts';
import { validateGlyphs } from './glyph-validation.ts';
import { paintOrder } from './isometric-projection.ts';
import { svgPaths } from './svg-backend.ts';

const BLADE: [number, number][] = [
	[-1, -0.5],
	[1, -1],
	[1, 1],
	[-1, 0.5],
];
const machine: GlyphDefinition = {
	id: 'machine',
	level: 'G2',
	intent: 'a housing with a fan, an air stream and a lamp',
	features: [
		feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.2], [0, 0, 0], 'casing')]),
		feature(
			'fan',
			'fan',
			[
				cylinder('hub', 'z', 0.06, 0.02, [0.05, 0, 0.11], 'casing'),
				prism('blade', 'z', BLADE, [0.08, 0.04, 0.01], [0.12, 0, 0.105], 'casing'),
			],
			{ motion: { kind: 'rotate', axis: 'z', about: [0.05, 0, 0.1], period: 2, fold: 4 } },
		),
		indicator(
			'stream',
			'air',
			[
				box('first', [0.04, 0.01, 0.04], [-0.1, 0.3, 0.3], 'air'),
				box('second', [0.04, 0.01, 0.04], [0.1, 0.3, 0.3], 'air'),
			],
			{ motion: { kind: 'flow', along: ['-z', '+x'], travel: 0.1, period: 2 } },
		),
		feature('lamp', 'lamp', [box('light', [0.04, 0.04, 0.01], [-0.1, 0.1, 0.105], 'air')], {
			detail: true,
			motion: { kind: 'pulse', depth: 0.5, period: 1 },
		}),
	],
};
const quiet: GlyphDefinition = {
	id: 'quiet',
	level: 'G2',
	from: 'machine',
	intent: 'the same machine with a fan that is stated again without a motion, and no stream',
	without: ['stream'],
	features: [feature('fan', 'fan', [cylinder('hub', 'z', 0.06, 0.02, [0.05, 0, 0.11], 'casing')])],
};
const plant: GlyphDefinition = {
	id: 'plant',
	level: 'G3',
	intent: 'a machine placed as a member',
	members: [{ id: 'unit', glyph: 'machine', at: [0.2, -0.1, 0], scale: 0.5 }],
};
const library = glyphLibrary([machine, quiet, plant]);
const rest = poseOf(library, 'machine');
const at = (pose: GlyphPose, key: string) => {
	const solid = pose.solids.find((candidate) => candidate.key === key);
	if (!solid) throw new Error(`no solid ${key}`);
	return solid;
};
const all = (phase: number) => poseInMotion(rest, () => phase);

describe('a pose in motion', () => {
	it('is the pose itself at every whole phase, so a motion starts and stops on the stated picture', () => {
		expect(all(0)).toBe(rest);
		expect(all(3)).toBe(rest);
		expect(all(-2)).toBe(rest);
	});

	it('is the same for the same phase, whatever was asked before', () => {
		const first = all(0.37);
		all(0.9);
		expect(all(0.37)).toEqual(first);
	});

	it('keeps every solid, key and shape: a moved pose goes wherever a pose goes', () => {
		const moved = all(0.3);
		expect(moved.solids.map((solid) => [solid.key, solid.shape, solid.axis])).toEqual(
			rest.solids.map((solid) => [solid.key, solid.shape, solid.axis]),
		);
		expect(paintOrder(moved).order).toHaveLength(rest.solids.length);
		expect(svgPaths(moved).length).toBeGreaterThan(0);
	});

	it('leaves features without a motion exactly as they are', () => {
		expect(at(all(0.3), 'housing/shell')).toBe(at(rest, 'housing/shell'));
	});
});

describe('rotate', () => {
	it('turns a blade about the stated pivot, counter-clockwise seen from the positive end of the axis', () => {
		const quarter = at(all(0.25), 'fan/blade');
		// East of the pivot at rest, north of it a quarter turn later.
		expect(quarter.at[0]).toBeCloseTo(0.05, 9);
		expect(quarter.at[1]).toBeCloseTo(0.07, 9);
		expect(quarter.at[2]).toBe(0.105);
		expect(quarter.extent[0]).toBeCloseTo(0.04, 9);
		expect(quarter.extent[1]).toBeCloseTo(0.08, 9);
		const half = at(all(0.5), 'fan/blade');
		expect(half.at[0]).toBeCloseTo(-0.02, 9);
		expect(half.at[1]).toBeCloseTo(0, 9);
	});

	it('keeps a turned prism a convex outline inside its own box', () => {
		for (const phase of [0.07, 0.19, 0.33, 0.61, 0.88]) {
			const blade = at(all(phase), 'fan/blade');
			const outline = blade.profile ?? [];
			expect(outline).toHaveLength(BLADE.length);
			for (const [u, v] of outline) {
				expect(Math.abs(u)).toBeLessThanOrEqual(1 + 1e-9);
				expect(Math.abs(v)).toBeLessThanOrEqual(1 + 1e-9);
			}
			outline.forEach(([u, v], index) => {
				const [u1, v1] = outline[(index + 1) % outline.length];
				const [u2, v2] = outline[(index + 2) % outline.length];
				// Counter-clockwise in actual size, which is what the faces are made from.
				const [hu, hv] = [blade.extent[0] / 2, blade.extent[1] / 2];
				expect((u1 - u) * hu * (v2 - v1) * hv - (v1 - v) * hv * (u2 - u1) * hu).toBeGreaterThan(0);
			});
		}
	});

	it('keeps the distance of every outline point from the pivot: a turn, not a distortion', () => {
		const distances = (pose: GlyphPose) => {
			const blade = at(pose, 'fan/blade');
			return (blade.profile ?? []).map(([u, v]) =>
				Math.hypot(blade.at[0] + (u * blade.extent[0]) / 2 - 0.05, blade.at[1] + (v * blade.extent[1]) / 2),
			);
		};
		const still = distances(rest);
		distances(all(0.41)).forEach((distance, index) => {
			expect(distance).toBeCloseTo(still[index], 9);
		});
	});

	it('leaves a hub that is round about the axis where it is', () => {
		const hub = at(all(0.3), 'fan/hub');
		expect(hub.at[0]).toBeCloseTo(0.05, 9);
		expect(hub.at[1]).toBeCloseTo(0, 9);
		expect(hub.extent).toEqual(at(rest, 'fan/hub').extent);
	});

	it('rests as often per turn as the picture repeats', () => {
		expect(restNear(0.3)).toBe(0);
		expect(restNear(0.3, 4)).toBe(0.25);
		expect(restNear(0.62, 4)).toBe(0.5);
	});
});

describe('flow', () => {
	it('moves each solid along its own heading, fading, and brings it back from behind', () => {
		// Two headings: the first solid has the first half of the cycle, the second the other.
		const early = at(all(0.1), 'stream/first');
		expect(early.at[2]).toBeLessThan(0.3);
		expect(early.at[0]).toBe(-0.1);
		expect(early.presence).toBeLessThan(1);
		const late = at(all(0.4), 'stream/first');
		expect(late.at[2]).toBeGreaterThan(0.3);
		expect(at(all(0.25), 'stream/first').presence).toBeCloseTo(0, 9);
	});

	it('never travels further than stated', () => {
		for (let phase = 0; phase < 1; phase += 0.01) {
			expect(Math.abs(at(all(phase), 'stream/first').at[2] - 0.3)).toBeLessThanOrEqual(0.05 + 1e-9);
			expect(Math.abs(at(all(phase), 'stream/second').at[0] - 0.1)).toBeLessThanOrEqual(0.05 + 1e-9);
		}
	});

	it('lets the shares take turns: one rests while the other travels', () => {
		const first = all(0.2);
		expect(at(first, 'stream/second')).toBe(at(rest, 'stream/second'));
		const second = all(0.6);
		expect(at(second, 'stream/first')).toBe(at(rest, 'stream/first'));
		expect(at(second, 'stream/second').at[0]).toBeGreaterThan(0.1);
	});

	it('runs backwards when the phase does', () => {
		// A phase going down replays the cycle from its end: what left ahead is seen coming back.
		for (const phase of [0.1, 0.3, 0.6, 0.85])
			for (const key of ['stream/first', 'stream/second'])
				expect(at(all(-phase), key).at[key === 'stream/first' ? 2 : 0]).toBeCloseTo(
					at(all(1 - phase), key).at[key === 'stream/first' ? 2 : 0],
					12,
				);
		const leaving = [0.55, 0.6, 0.65].map((phase) => at(all(phase), 'stream/second').at[0]);
		const returning = [-0.35, -0.4, -0.45].map((phase) => at(all(phase), 'stream/second').at[0]);
		expect(leaving[0] < leaving[1] && leaving[1] < leaving[2]).toBe(true);
		expect(returning[0] > returning[1] && returning[1] > returning[2]).toBe(true);
	});
});

describe('pulse', () => {
	it('dims by the stated depth and comes back', () => {
		expect(at(all(0.5), 'lamp/light').presence).toBeCloseTo(0.5, 9);
		expect(at(all(0.25), 'lamp/light').presence).toBeCloseTo(0.75, 9);
		expect(at(all(1), 'lamp/light').presence).toBeUndefined();
	});
});

describe('a motion travels with its feature', () => {
	it('is inherited, removed with a dropped feature, and removed by restating the feature without it', () => {
		expect(rest.motions?.map((stated) => stated.feature)).toEqual(['fan', 'stream', 'lamp']);
		expect(poseOf(library, 'quiet').motions?.map((stated) => stated.feature)).toEqual(['lamp']);
	});

	it('is placed and scaled with a member: its pivot moves, its travel shrinks', () => {
		const placed = poseOf(library, 'plant');
		const fan = placed.motions?.find((stated) => stated.feature === 'unit/fan')?.motion;
		expect(fan).toMatchObject({ kind: 'rotate', about: [0.225, -0.1, 0.05] });
		const stream = placed.motions?.find((stated) => stated.feature === 'unit/stream')?.motion;
		expect(stream).toMatchObject({ kind: 'flow', travel: 0.05 });
		// The member's blade turns about the member's own fan, wherever the member stands.
		const blade = at(
			poseInMotion(placed, () => 0.25),
			'unit/fan/blade',
		);
		expect(blade.at[0]).toBeCloseTo(0.225, 9);
		expect(blade.at[1]).toBeCloseTo(-0.1 + 0.035, 9);
	});

	it('survives being placed on a stage and drawn compact', () => {
		const staged = placePose(rest, [1, 0, -1], 2);
		expect(staged.motions?.[0].motion).toMatchObject({ about: [1.1, 0, -0.8] });
		const compact = atDetail(rest, 'compact');
		expect(compact.motions).toBe(rest.motions);
		// The lamp is detail: compact has no solid for its pulse to dim, and nothing breaks.
		expect(poseInMotion(compact, () => 0.5).solids.some((solid) => solid.feature === 'lamp')).toBe(false);
	});

	it('is refused when the feature cannot perform it', () => {
		const broken: GlyphDefinition = {
			id: 'broken',
			level: 'G1',
			intent: 'motions no solid can perform',
			features: [
				feature('door', 'door', [box('leaf', [0.2, 0.4, 0.02], [0, 0, 0], 'casing')], {
					motion: { kind: 'rotate', axis: 'y', about: [0, 0, 0], period: 2 },
				}),
				indicator('stream', 'air', [box('one', [0.1, 0.01, 0.1], [0, 0.4, 0], 'air')], {
					motion: { kind: 'flow', along: ['+x', '-x'], travel: 0.1, period: 2 },
				}),
				feature('lamp', 'lamp', [box('light', [0.05, 0.05, 0.05], [0.3, 0, 0], 'air')], {
					motion: { kind: 'pulse', depth: 2, period: 0 },
				}),
			],
		};
		const found = validateGlyphs([broken]).filter((finding) => finding.code === 'invalid-motion');
		expect(found.map((finding) => finding.message.split('"')[1])).toEqual(['door', 'lamp', 'lamp', 'stream']);
	});
});

describe('oscillate', () => {
	it('is zero at rest and at every half cycle, and never more than the amplitude', () => {
		expect(oscillation(10, 0)).toBe(0);
		expect(oscillation(10, 0.5)).toBeCloseTo(0, 12);
		expect(oscillation(10, 0.25)).toBeCloseTo((10 * Math.PI) / 180, 12);
		for (let phase = 0; phase < 1; phase += 0.01)
			expect(Math.abs(oscillation(10, phase))).toBeLessThanOrEqual((10 * Math.PI) / 180 + 1e-12);
	});

	it('turns the whole pose about one vertical line and leaves every solid where it is', () => {
		expect(oscillated(rest, [0, 0], 0)).toBe(rest);
		const turned = oscillated(rest, [0.1, -0.2], 0.15);
		expect(turned.solids.map((solid) => [solid.at, solid.extent])).toEqual(
			rest.solids.map((solid) => [solid.at, solid.extent]),
		);
		const [still, moved] = [facesOf(rest), facesOf(turned)];
		expect(moved).toHaveLength(still.length);
		moved.forEach((face, index) => {
			face.points.forEach((point, corner) => {
				const before = still[index].points[corner];
				expect(point[1]).toBe(before[1]);
				expect(Math.hypot(point[0] - 0.1, point[2] + 0.2)).toBeCloseTo(Math.hypot(before[0] - 0.1, before[2] + 0.2), 9);
			});
			// The light turns with the glyph: a face keeps its brightness.
			expect(face.light).toBe(still[index].light);
		});
		// The same solids in the same order, so what is see-through is still sorted correctly.
		expect(paintOrder(turned)).toEqual(paintOrder(rest));
	});

	it('turns about the placed line when the pose is placed', () => {
		const placed = placePose(oscillated(rest, [0, 0], 0.1), [2, 0, 3], 2);
		expect(placed.solids[0].yaw).toEqual({ about: [2, 3], angle: 0.1 });
	});
});

/**
 * A pose in motion: pure functions of a pose and a **phase**, with no clock, no backend and no
 * frame loop. Both render backends draw the pose this returns, exactly as they draw a transition
 * frame, so they cannot disagree about a motion and neither carries behaviour of its own.
 *
 * A phase counts cycles. At every whole phase a motion is back at rest, in the pose the
 * definition states: that one rule is what lets a motion start from a still picture, stop on
 * one, and hand over to an unfold without a jump. Running a phase backwards runs the motion
 * backwards.
 *
 * The vocabulary is four operations:
 * - **oscillate** — ambient: a whole glyph turns a little about its vertical axis and comes
 *   back. It is not stated by any glyph, since any glyph is a thing in space;
 * - **rotate**, **flow**, **pulse** — functional: what a feature does when the technology is at
 *   work, stated on that feature (`FeatureMotion`).
 *
 * A moved solid is still an axis-aligned solid of the same shape under the same key, which is
 * what keeps the SVG paint order exact and lets a moved pose go wherever a pose goes.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { FeatureMotion, FlowHeading, GlyphAxis, ProfilePoint } from './glyph-definition.ts';
import type { GlyphPose, PoseSolid } from './glyph-pose.ts';

/** The two axes across `axis`, in cyclic order: the plane a rotation about it happens in. */
const ACROSS: Record<GlyphAxis, readonly [number, number]> = { x: [1, 2], y: [2, 0], z: [0, 1] };
const AXIS_INDEX: Record<GlyphAxis, number> = { x: 0, y: 1, z: 2 };

/** The part of a phase within its cycle, 0 to 1, for a phase running either way. */
const within = (phase: number): number => phase - Math.floor(phase);

/** The phase a motion is at rest nearest to `phase`. A picture that repeats `fold` times a turn rests that often. */
export const restNear = (phase: number, fold = 1): number => Math.round(phase * fold) / fold;

/** How often per cycle a motion passes through its rest pose. */
export const foldOf = (motion: FeatureMotion): number => (motion.kind === 'rotate' ? (motion.fold ?? 1) : 1);

/** The feature's solids turned about the motion's axis by `phase` turns. */
function rotated(solid: PoseSolid, motion: FeatureMotion & { kind: 'rotate' }, phase: number): PoseSolid {
	// A solid that does not lie along the axis cannot turn about it and stay axis-aligned.
	if (solid.shape === 'box' || solid.axis !== motion.axis) return solid;
	const [u, v] = ACROSS[motion.axis];
	const angle = phase * Math.PI * 2;
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const about = (pu: number, pv: number): [number, number] => {
		const [du, dv] = [pu - motion.about[u], pv - motion.about[v]];
		return [motion.about[u] + du * cos - dv * sin, motion.about[v] + du * sin + dv * cos];
	};
	const at: Vec3 = [...solid.at];
	if (!solid.profile) {
		// A cylinder is round about its own axis: only its centre travels.
		[at[u], at[v]] = about(solid.at[u], solid.at[v]);
		return { ...solid, at };
	}
	// A prism: its outline turns, and the box the outline is stated in is the turned outline's own.
	const [hu, hv] = [solid.extent[u] / 2, solid.extent[v] / 2];
	const outline = solid.profile.map(([pu, pv]) => about(solid.at[u] + pu * hu, solid.at[v] + pv * hv));
	const us = outline.map((point) => point[0]);
	const vs = outline.map((point) => point[1]);
	const [minU, maxU, minV, maxV] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
	const extent: Vec3 = [...solid.extent];
	[extent[u], extent[v]] = [maxU - minU, maxV - minV];
	[at[u], at[v]] = [(minU + maxU) / 2, (minV + maxV) / 2];
	const profile = outline.map(
		([pu, pv]): ProfilePoint => [(pu - at[u]) / (extent[u] / 2), (pv - at[v]) / (extent[v] / 2)],
	);
	return { ...solid, at, extent, profile };
}

const headingOf = (heading: FlowHeading): [number, number] => [
	AXIS_INDEX[heading[1] as GlyphAxis],
	heading[0] === '-' ? -1 : 1,
];

/**
 * A solid of a flow: `index` of `count` in its feature. The solids are shared out among the
 * headings in order; each share has its own part of the cycle, and rests for the others'.
 */
function flowed(
	solid: PoseSolid,
	motion: FeatureMotion & { kind: 'flow' },
	phase: number,
	index: number,
	count: number,
): PoseSolid {
	const shares = motion.along.length;
	const share = Math.min(shares - 1, Math.floor((index * shares) / count));
	const local = within(phase) * shares - share;
	if (local <= 0 || local >= 1) return solid;
	const [axis, sign] = headingOf(motion.along[share]);
	// Ahead and fading for the first half; then behind, returning, for the second.
	const at: Vec3 = [...solid.at];
	at[axis] += sign * motion.travel * (local < 0.5 ? local : local - 1);
	const presence = Math.cos(local * Math.PI) ** 2;
	return { ...solid, at, presence: (solid.presence ?? 1) * presence };
}

const pulsed = (solid: PoseSolid, motion: FeatureMotion & { kind: 'pulse' }, phase: number): PoseSolid => ({
	...solid,
	presence: (solid.presence ?? 1) * (1 - (motion.depth * (1 - Math.cos(phase * Math.PI * 2))) / 2),
});

/**
 * The pose with each moving feature at the phase `phaseOf` gives it. A feature left at a whole
 * phase, and every feature without a motion, is returned as it is: a pose at rest is the same
 * pose, not a copy.
 */
export function poseInMotion(
	pose: GlyphPose,
	phaseOf: (motion: FeatureMotion, feature: string) => number,
): GlyphPose {
	if (!pose.motions?.length) return pose;
	const motions = new Map(pose.motions.map(({ feature, motion }) => [feature, motion]));
	const counts = new Map<string, number>();
	for (const solid of pose.solids)
		if (motions.has(solid.feature)) counts.set(solid.feature, (counts.get(solid.feature) ?? 0) + 1);
	const seen = new Map<string, number>();
	let moved = false;
	const solids = pose.solids.map((solid) => {
		const motion = motions.get(solid.feature);
		if (!motion) return solid;
		const index = seen.get(solid.feature) ?? 0;
		seen.set(solid.feature, index + 1);
		const phase = phaseOf(motion, solid.feature);
		if (Number.isInteger(phase)) return solid;
		moved = true;
		if (motion.kind === 'rotate') return rotated(solid, motion, phase);
		if (motion.kind === 'flow') return flowed(solid, motion, phase, index, counts.get(solid.feature) ?? 1);
		return pulsed(solid, motion, phase);
	});
	return moved ? { ...pose, solids } : pose;
}

/** The angle, in radians, of an oscillation of `amplitude` degrees at `phase`: zero at every half cycle. */
export const oscillation = (amplitude: number, phase: number): number =>
	((amplitude * Math.PI) / 180) * Math.sin(phase * Math.PI * 2);

/**
 * The pose turned as a whole by `angle` (radians) about the vertical through `about` (x, z):
 * equipment, pipes, wall and ground together, as one thing in space. A zero angle is the pose itself.
 */
export function oscillated(pose: GlyphPose, about: readonly [number, number], angle: number): GlyphPose {
	if (angle === 0) return pose;
	return { ...pose, solids: pose.solids.map((solid) => ({ ...solid, yaw: { about, angle } })) };
}

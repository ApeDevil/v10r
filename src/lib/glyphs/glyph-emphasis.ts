/**
 * A pose shown with emphasis: some solids held back, some moved apart. Pure functions of a pose,
 * like a pose in motion (`glyph-motion.ts`), so both render backends draw the result as they draw
 * any pose and neither learns what a housing or a focus is.
 *
 * Holding back uses **presence**, the share of its opacity a solid keeps: the same number a
 * transition and a pulse use, so the three multiply. Moving apart only moves: a moved solid is
 * the same axis-aligned solid under the same key.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { GlyphPose, PoseSolid } from './glyph-pose.ts';

/**
 * The pose with each solid keeping the share of its presence `shareOf` gives it (0 hides it, 1
 * leaves it). A pose in which every share is 1 is returned as it is.
 */
export function heldBack(pose: GlyphPose, shareOf: (solid: PoseSolid) => number): GlyphPose {
	let changed = false;
	const solids = pose.solids.map((solid) => {
		const share = Math.max(0, Math.min(1, shareOf(solid)));
		if (share === 1) return solid;
		changed = true;
		return { ...solid, presence: (solid.presence ?? 1) * share };
	});
	return changed ? { ...pose, solids } : pose;
}

/**
 * The pose with each solid moved by what `offsetOf` gives it. Apply it to a pose already in
 * motion: a motion's pivot is stated where the feature rests, not where it has been moved to.
 */
export function movedApart(pose: GlyphPose, offsetOf: (solid: PoseSolid) => Vec3 | undefined): GlyphPose {
	let changed = false;
	const solids = pose.solids.map((solid) => {
		const offset = offsetOf(solid);
		if (!offset || offset.every((value) => value === 0)) return solid;
		changed = true;
		const at: Vec3 = [solid.at[0] + offset[0], solid.at[1] + offset[1], solid.at[2] + offset[2]];
		return { ...solid, at };
	});
	return changed ? { ...pose, solids } : pose;
}

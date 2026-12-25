/**
 * The trial's adaptive geometry: a cylinder drawn with only as many sides as its size in the picture
 * needs. It rewrites a pose, so the glyph kernel and both render backends stay as they are.
 */
import type { ProfilePoint } from '#lib/glyphs/glyph-definition.ts';
import { CYLINDER_SIDES } from '#lib/glyphs/glyph-faces.ts';
import type { GlyphPose, PoseSolid } from '#lib/glyphs/glyph-pose.ts';

/** The most an outline may move, in CSS pixels. Fixed before anything was measured. */
export const TOLERANCE = 0.5;

/** An isometric picture draws no length longer than this many times its size in the cell. */
const LONGEST_IN_PICTURE = Math.sqrt(3 / 2);

export const SIDE_STEPS = [4, 6, 8, 12, CYLINDER_SIDES] as const;

/** How far the middle of a side lies inside the circle its corners stand on, for a radius of 1. */
const sagitta = (sides: number) => 1 - Math.cos(Math.PI / sides);

/** The radius of the circle a cylinder's corners stand on, in CSS pixels, however the view is turned. */
export function pictureRadius(solid: PoseSolid, pixelsPerCell: number): number {
	const across = solid.extent.filter((_, index) => index !== 'xyz'.indexOf(solid.axis));
	return (Math.max(...across) / 2) * LONGEST_IN_PICTURE * pixelsPerCell;
}

export const sidesFor = (radius: number, tolerance = TOLERANCE): number =>
	SIDE_STEPS.find((sides) => radius * sagitta(sides) <= tolerance) ?? CYLINDER_SIDES;

const outlines = new Map<number, readonly ProfilePoint[]>();
export function outlineOf(sides: number): readonly ProfilePoint[] {
	let outline = outlines.get(sides);
	if (!outline) {
		outline = Array.from({ length: sides }, (_, index): ProfilePoint => {
			const angle = (index / sides) * Math.PI * 2;
			return [Math.cos(angle), Math.sin(angle)];
		});
		outlines.set(sides, outline);
	}
	return outline;
}

export type SidesOf = (solid: PoseSolid) => number;

/** The pose with every cylinder stated as a prism of the sides asked for; every other solid is the same object. */
export const withSides = (pose: GlyphPose, sidesOf: SidesOf): GlyphPose => ({
	...pose,
	solids: pose.solids.map((solid) =>
		solid.shape === 'cylinder' ? { ...solid, shape: 'prism', profile: outlineOf(sidesOf(solid)) } : solid,
	),
});

export const bySize =
	(pixelsPerCell: number, tolerance = TOLERANCE): SidesOf =>
	(solid) =>
		sidesFor(pictureRadius(solid, pixelsPerCell), tolerance);

/** As `bySize`, but a cylinder never loses sides while the same motion runs: one `heldBySize` per motion. */
export function heldBySize(pixelsPerCell: number, tolerance = TOLERANCE): SidesOf {
	const held = new Map<string, number>();
	const wanted = bySize(pixelsPerCell, tolerance);
	return (solid) => {
		const sides = Math.max(held.get(solid.key) ?? 0, wanted(solid));
		held.set(solid.key, sides);
		return sides;
	};
}

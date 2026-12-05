/**
 * Which feature of a pose is under a point of the picture: what a reader means by tapping "the
 * compressor". Pure and backend-free. Both render backends draw the faces of `glyph-faces.ts`
 * through the same isometric view, turned about the vertical by `turn` in 3D, so one answer
 * serves the SVG picture and the WebGL canvas alike, and neither needs a picking pass of its own.
 *
 * A face counts where it faces the viewer and is drawn at least at `least` of its presence, so a
 * see-through housing does not catch a tap meant for what is inside it.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { facesOf } from './glyph-faces.ts';
import type { GlyphPose } from './glyph-pose.ts';
import { facesCamera, projectPoint } from './isometric-projection.ts';
import { SVG_UNITS } from './svg-backend.ts';

/** The least presence a face keeps and still catches a tap: an out-of-focus element does, a see-through housing does not. */
export const PICKABLE_PRESENCE = 0.25;

/** A point turned about the vertical the way the 3D view turns the picture. */
export const turnedPoint = ([x, y, z]: Vec3, turn: number): Vec3 => {
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	return [x * cos - z * sin, y, x * sin + z * cos];
};

/** Depth towards the viewer of the isometric view: larger is nearer. */
const nearness = ([x, y, z]: Vec3): number => x + y + z;

/**
 * The feature under `point`, in picture units (those of an SVG `viewBox`), seen turned by `turn`
 * radians; none when the point is on nothing that can be picked.
 */
export function featureAt(
	pose: GlyphPose,
	[px, py]: readonly [number, number],
	turn = 0,
	least = PICKABLE_PRESENCE,
): string | undefined {
	let best: { feature: string; near: number } | undefined;
	for (const face of facesOf(pose)) {
		if ((face.presence ?? 1) < least) continue;
		const normal = turnedPoint(face.normal, turn);
		if (!facesCamera(normal)) continue;
		const points = face.points.map((point) => turnedPoint(point, turn));
		const flat = points.map((point) => projectPoint(point).map((value) => value * SVG_UNITS) as [number, number]);
		// A convex face fans into triangles from its first point; the point lies in one of them or in none.
		for (let index = 1; index < flat.length - 1; index++) {
			const weights = barycentric([px, py], flat[0], flat[index], flat[index + 1]);
			if (!weights) continue;
			const near =
				weights[0] * nearness(points[0]) +
				weights[1] * nearness(points[index]) +
				weights[2] * nearness(points[index + 1]);
			if (!best || near > best.near) best = { feature: pose.solids[face.solid].feature, near };
			break;
		}
	}
	return best?.feature;
}

/** The point's weights in the triangle, when it lies inside it (edges included). */
function barycentric(
	[px, py]: readonly [number, number],
	[ax, ay]: readonly [number, number],
	[bx, by]: readonly [number, number],
	[cx, cy]: readonly [number, number],
): [number, number, number] | undefined {
	const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
	if (Math.abs(area) < 1e-12) return undefined;
	const u = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
	const v = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
	const w = 1 - u - v;
	const slack = -1e-9;
	return u >= slack && v >= slack && w >= slack ? [u, v, w] : undefined;
}

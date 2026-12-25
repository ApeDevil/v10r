/**
 * The one fixed view every glyph is seen from — isometric, the camera towards (1, 1, 1) — and
 * the order solids must be painted in under it.
 *
 * With the camera on that diagonal, solid A is behind solid B whenever A ends before B begins
 * on some axis. Faces of one convex solid never overlap once back faces are dropped, so only
 * solids need an order. (Ordering faces by depth, the usual shortcut, is wrong for a small
 * solid sitting on a large face: the prototype lost a fan behind its own housing.) The rule
 * needs solids that do not pass through each other, which glyph validation enforces at rest
 * (a solid stated to lie `inside` another is painted before it, being behind its faces);
 * while a transition moves them, pairs can be `unordered` for a few frames.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { type GlyphPose, liesInside, type PoseBounds, solidBounds } from './glyph-pose.ts';

const COS_30 = Math.cos(Math.PI / 6);
const SIN_30 = 0.5;

/** A point in the cell → the picture plane: x to the right, y down. */
export const projectPoint = (point: Vec3): [number, number] => [pictureX(point), pictureY(point)];

/** `projectPoint`'s two halves, for a caller that projects thousands of points a frame and keeps no pair. */
export const pictureX = (point: Vec3): number => (point[0] - point[2]) * COS_30;
export const pictureY = (point: Vec3): number => (point[0] + point[2]) * SIN_30 - point[1];

/** Whether a face with this outward normal looks at the camera. */
export const facesCamera = (normal: Vec3): boolean => normal[0] + normal[1] + normal[2] > 1e-9;

/** The world offset that moves a glyph by (dx, dy) in the picture plane without changing its depth order. */
export const pictureOffset = (dx: number, dy: number): Vec3 => [dx / (2 * COS_30), -dy, -dx / (2 * COS_30)];

/**
 * The square every glyph's picture must fit, centred on the cell's centre, in cell units. It is
 * tighter than the cell's own picture (1.73 × 2) because nothing is ever drawn in a cell's far
 * corners: at 72 px that margin was a third of the glyph.
 */
export const GLYPH_FRAME = 1.5;

/** Solids may touch; this is how close counts as touching. */
const TOUCH = 1e-9;

/** Whether two boxes share volume; touching faces do not count. */
export const boundsIntersect = (a: PoseBounds, b: PoseBounds): boolean =>
	[0, 1, 2].every((axis) => a.min[axis] < b.max[axis] - TOUCH && b.min[axis] < a.max[axis] - TOUCH);

/** A ends before B begins on some axis, so A is behind B from the fixed view. */
export const endsBefore = ({ max }: PoseBounds, { min }: PoseBounds): boolean =>
	max[0] <= min[0] + TOUCH || max[1] <= min[1] + TOUCH || max[2] <= min[2] + TOUCH;

/** Left, top, right, bottom in the picture plane. */
export type PictureBox = [number, number, number, number];

/** Whether two picture boxes share area; touching edges do not count. */
export const picturesOverlap = (p: PictureBox, q: PictureBox): boolean =>
	p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];

/** The picture box of a solid's bounds. */
export const pictureBox = ({ min, max }: PoseBounds): PictureBox => [
	(min[0] - max[2]) * COS_30,
	(min[0] + min[2]) * SIN_30 - max[1],
	(max[0] - min[2]) * COS_30,
	(max[0] + max[2]) * SIN_30 - min[1],
];

export interface PaintOrder {
	/** Indices into the pose's solids, back to front. */
	order: number[];
	/** Pairs that overlap in the picture and that the rule cannot order: they pass through each other. */
	unordered: number;
}

export function paintOrder(pose: GlyphPose): PaintOrder {
	const bounds = pose.solids.map(solidBounds);
	const boxes = bounds.map(pictureBox);
	const behind: number[][] = pose.solids.map(() => []);
	let unordered = 0;
	for (let a = 0; a < bounds.length; a++) {
		const p = boxes[a];
		for (let b = a + 1; b < bounds.length; b++) {
			if (!picturesOverlap(p, boxes[b])) continue;
			const aFirst = endsBefore(bounds[a], bounds[b]);
			const bFirst = endsBefore(bounds[b], bounds[a]);
			if (aFirst && !bFirst) behind[b].push(a);
			else if (bFirst && !aFirst) behind[a].push(b);
			else if (aFirst && bFirst) continue;
			// A solid inside another by intent is behind the faces of what holds it.
			else if (liesInside(pose.solids, pose.solids[a], pose.solids[b].feature)) behind[b].push(a);
			else if (liesInside(pose.solids, pose.solids[b], pose.solids[a].feature)) behind[a].push(b);
			else unordered++;
		}
	}
	return { order: backToFront(behind), unordered };
}

/** Depth-first: everything behind an index comes before it. A cycle is cut where it closes. */
export function backToFront(behind: readonly (readonly number[])[]): number[] {
	const order: number[] = [];
	const state = new Uint8Array(behind.length);
	const visit = (index: number) => {
		if (state[index]) return;
		state[index] = 1;
		for (const other of behind[index]) visit(other);
		order.push(index);
	};
	for (let index = 0; index < behind.length; index++) visit(index);
	return order;
}

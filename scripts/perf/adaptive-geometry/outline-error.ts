/**
 * How far the outline of each drawn solid is from where it was, in CSS pixels. Solids are convex, so
 * their pictures are, and the distance between two convex outlines is reached at a corner: this is exact.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { facesOf } from '#lib/glyphs/glyph-faces.ts';
import { turnedPoint } from '#lib/glyphs/glyph-picking.ts';
import type { PoseSolid } from '#lib/glyphs/glyph-pose.ts';
import { projectPoint } from '#lib/glyphs/isometric-projection.ts';

type Point = [number, number];

const turnOf = ([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

/** Corners of neighbouring faces differ in their last digits; a billionth of a pixel makes them one point again. */
const settled = (value: number) => Math.round(value * 1e9) / 1e9;

function hullOf(points: Point[]): Point[] {
	const sorted = points
		.map(([x, y]): Point => [settled(x), settled(y)])
		.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
	const half = (ordered: Point[]) => {
		const chain: Point[] = [];
		for (const point of ordered) {
			while (chain.length > 1 && turnOf(chain[chain.length - 2], chain[chain.length - 1], point) <= 1e-8) chain.pop();
			chain.push(point);
		}
		return chain.slice(0, -1);
	};
	return [...half(sorted), ...half(sorted.toReversed())];
}

/** The outline a solid has in the picture, in CSS pixels, seen turned by `turn` radians. */
export const pictureOutline = (solid: PoseSolid, pixelsPerCell: number, turn = 0): Point[] =>
	hullOf(
		facesOf({ solids: [solid] }).flatMap((face) =>
			face.points.map(
				(point: Vec3) => projectPoint(turnedPoint(point, turn)).map((value) => value * pixelsPerCell) as Point,
			),
		),
	);

export const areaOf = (outline: Point[]): number =>
	Math.abs(
		outline.reduce((sum, [x, y], index) => {
			const [nx, ny] = outline[(index + 1) % outline.length];
			return sum + x * ny - nx * y;
		}, 0),
	) / 2;

/** From a point to the nearest place on an outline's line. */
export function distanceToLine([px, py]: Point, outline: Point[]): number {
	return Math.min(
		...outline.map(([ax, ay], index) => {
			const [bx, by] = outline[(index + 1) % outline.length];
			const [dx, dy] = [bx - ax, by - ay];
			const along = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
			return Math.hypot(px - ax - along * dx, py - ay - along * dy);
		}),
	);
}

const within = (point: Point, outline: Point[]) =>
	outline.every((corner, index) => turnOf(corner, outline[(index + 1) % outline.length], point) >= -1e-9);

/** The furthest any part of one outline's area is from the other's, either way round. */
export const outlineDistance = (a: Point[], b: Point[]): number =>
	Math.max(
		...a.map((point) => (within(point, b) ? 0 : distanceToLine(point, b))),
		...b.map((point) => (within(point, a) ? 0 : distanceToLine(point, a))),
	);

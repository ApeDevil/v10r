/** Geometry the Atlas layouts share: rounding, label fitting, trimmed connectors and bundled curves. */

import { recordRadius } from '#lib/ontology/atlas-layout.ts';
import type { AtlasProjection, AtlasRecord } from '#patterns/atlas-projection.ts';

export type StagePoint = [number, number];

/** One decimal: enough for a 1600-unit stage, a third of the bytes of full precision. */
export const round = (value: number): number => Math.round(value * 10) / 10;

export function shorten(text: string, characters: number): string {
	const limit = Math.max(4, Math.floor(characters));
	return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

export const recordsIn = (atlas: AtlasProjection, category: string): AtlasRecord[] =>
	atlas.records.filter((record) => record.category === category);

/** The drawn radius of a record's mark under a layout's scale, with room for its maturity ring. */
export const reach = (record: AtlasRecord, scale = 1): number => recordRadius(record.incoming) * scale + 3.5;

/** Moves `from` toward `to` by `distance`, so a connector stops at a mark's edge and its end mark shows. */
export function approach(from: StagePoint, to: StagePoint, distance: number): StagePoint {
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const length = Math.hypot(dx, dy) || 1;
	const step = Math.min(distance, length / 2.5);
	return [from[0] + (dx / length) * step, from[1] + (dy / length) * step];
}

/** A shallow arc between two marks, bowed to one consistent side, stopping at both edges. */
export function arc(a: StagePoint, b: StagePoint, radiusA: number, radiusB: number, bow = 0.16, limit = 70): string {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const length = Math.hypot(dx, dy) || 1;
	const offset = Math.min(limit, length * bow);
	const control: StagePoint = [(a[0] + b[0]) / 2 - (dy / length) * offset, (a[1] + b[1]) / 2 + (dx / length) * offset];
	const start = approach(a, control, radiusA);
	const end = approach(b, control, radiusB);
	return `M${round(start[0])},${round(start[1])} Q${round(control[0])},${round(control[1])} ${round(end[0])},${round(end[1])}`;
}

/**
 * A uniform cubic B-spline through `points`, first straightened toward the chord by `1 - beta`
 * (Holten's hierarchical edge bundling). The curve starts and ends exactly on the first and last point.
 */
export function bundle(points: readonly StagePoint[], beta: number): string {
	const last = points.length - 1;
	const [x0, y0] = points[0];
	const [xn, yn] = points[last];
	const straightened = points.map(([x, y], index): StagePoint => {
		const t = last === 0 ? 0 : index / last;
		return [beta * x + (1 - beta) * (x0 + (xn - x0) * t), beta * y + (1 - beta) * (y0 + (yn - y0) * t)];
	});
	// Tripled ends clamp the spline to its endpoints.
	const knots = [straightened[0], straightened[0], ...straightened, straightened[last], straightened[last]];
	let d = `M${round(x0)},${round(y0)}`;
	for (let index = 1; index < knots.length - 2; index++) {
		const [p1, p2, p3] = [knots[index], knots[index + 1], knots[index + 2]];
		const c1: StagePoint = [(2 * p1[0] + p2[0]) / 3, (2 * p1[1] + p2[1]) / 3];
		const c2: StagePoint = [(p1[0] + 2 * p2[0]) / 3, (p1[1] + 2 * p2[1]) / 3];
		const end: StagePoint = [(p1[0] + 4 * p2[0] + p3[0]) / 6, (p1[1] + 4 * p2[1] + p3[1]) / 6];
		d += ` C${round(c1[0])},${round(c1[1])} ${round(c2[0])},${round(c2[1])} ${round(end[0])},${round(end[1])}`;
	}
	return d;
}

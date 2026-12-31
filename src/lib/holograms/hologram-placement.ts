import type { HologramPoint } from './hologram-talk.ts';

/** Where something is in space: its three axes, already scaled, and its middle. */
export interface HologramFrame {
	x: HologramPoint;
	y: HologramPoint;
	z: HologramPoint;
	origin: HologramPoint;
}

export const WORLD: HologramFrame = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], origin: [0, 0, 0] };

const turned = ({ x, y, z }: HologramFrame, [a, b, c]: HologramPoint): HologramPoint => [
	x[0] * a + y[0] * b + z[0] * c,
	x[1] * a + y[1] * b + z[1] * c,
	x[2] * a + y[2] * b + z[2] * c,
];

export function localToWorld(frame: HologramFrame, point: HologramPoint): HologramPoint {
	const [x, y, z] = turned(frame, point);
	return [x + frame.origin[0], y + frame.origin[1], z + frame.origin[2]];
}

export function frameOf(at: HologramPoint, turn: number, tilt: number, scale: number): HologramFrame {
	const [ct, st, cr, sr] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
	return {
		x: [ct * cr * scale, sr * scale, -st * cr * scale],
		y: [-ct * sr * scale, cr * scale, st * sr * scale],
		z: [st * scale, 0, ct * scale],
		origin: at,
	};
}

export const within = (outer: HologramFrame, inner: HologramFrame): HologramFrame => ({
	x: turned(outer, inner.x),
	y: turned(outer, inner.y),
	z: turned(outer, inner.z),
	origin: localToWorld(outer, inner.origin),
});

const between = (a: HologramPoint, b: HologramPoint, t: number): HologramPoint => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t,
];

export const blended = (a: HologramFrame, b: HologramFrame, t: number): HologramFrame => ({
	x: between(a.x, b.x, t),
	y: between(a.y, b.y, t),
	z: between(a.z, b.z, t),
	origin: between(a.origin, b.origin, t),
});

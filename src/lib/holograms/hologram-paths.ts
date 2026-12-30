import type { HologramPoint, StrokeLine } from './hologram-talk.ts';

export const along = (a: HologramPoint, b: HologramPoint, t: number): HologramPoint => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t,
];
export const distance = (a: HologramPoint, b: HologramPoint) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const pathLength = (path: readonly HologramPoint[]) =>
	path.slice(1).reduce((sum, point, i) => sum + distance(path[i], point), 0);

export function pointOnPath(path: readonly HologramPoint[], t: number): HologramPoint {
	let left = Math.min(1, Math.max(0, t)) * pathLength(path);
	for (let i = 1; i < path.length; i++) {
		const step = distance(path[i - 1], path[i]);
		if (left <= step && step > 0) return along(path[i - 1], path[i], left / step);
		left -= step;
	}
	return path[path.length - 1];
}

const CORNER_STEPS = 5;

export function roundedOutline(
	width: number,
	height: number,
	radius: number,
	z = 0,
	center: HologramPoint = [0, 0, 0],
): HologramPoint[] {
	const [w, h] = [width / 2 - radius, height / 2 - radius];
	const corners = [
		[-w, h, Math.PI],
		[w, h, Math.PI / 2],
		[w, -h, 0],
		[-w, -h, -Math.PI / 2],
	];
	const path = corners.flatMap(([x, y, from]) =>
		Array.from({ length: CORNER_STEPS + 1 }, (_, i): HologramPoint => {
			const angle = from - (i / CORNER_STEPS) * (Math.PI / 2);
			return [center[0] + x + Math.cos(angle) * radius, center[1] + y + Math.sin(angle) * radius, center[2] + z];
		}),
	);
	return [...path, path[0]];
}

const wobble = (seed: number, t: number) =>
	Math.sin(t * 5.1 + seed * 1.7) * 0.5 + Math.sin(t * 11.3 + seed * 3.1) * 0.3 + Math.sin(t * 23.7 + seed) * 0.12;

export function handDrawn(path: readonly HologramPoint[], unsteadiness: number, seed = 1, steps = 40): HologramPoint[] {
	return Array.from({ length: steps + 1 }, (_, i): HologramPoint => {
		const t = i / steps;
		const [x, y, z] = pointOnPath(path, t);
		return [x + wobble(seed, t * 3) * unsteadiness, y + wobble(seed + 7, t * 3) * unsteadiness, z];
	});
}

export const arcPath = (from: HologramPoint, to: HologramPoint, rise: number, steps = 24): HologramPoint[] =>
	Array.from({ length: steps + 1 }, (_, i): HologramPoint => {
		const t = i / steps;
		const [x, y, z] = along(from, to, t);
		return [x, y + rise * 4 * t * (1 - t), z];
	});

export function sketchedArrow(
	from: HologramPoint,
	to: HologramPoint,
	rise: number,
	head: number,
	seed = 1,
): StrokeLine[] {
	const shaft = handDrawn(arcPath(from, to, rise), head * 0.09, seed);
	const before = shaft[shaft.length - 5];
	const level = Math.hypot(to[0] - before[0], to[2] - before[2]) * (to[0] < before[0] ? -1 : 1);
	const heading = Math.atan2(to[1] - before[1], level);
	const slope = level === 0 ? 0 : (to[2] - before[2]) / level;
	const barb = (side: number): HologramPoint => {
		const back = -Math.cos(heading + side * 0.62) * head;
		return [
			to[0] + (back * (to[0] - before[0])) / (level || 1),
			to[1] - Math.sin(heading + side * 0.62) * head,
			to[2] + back * slope,
		];
	};
	return [
		{ path: shaft, span: [0, 0.7] },
		{ path: handDrawn([barb(1), to, barb(-1)], head * 0.05, seed + 3, 14), span: [0.74, 1] },
	];
}

export function sketchedCircle(width: number, height: number, seed = 1): StrokeLine[] {
	const steps = 64;
	const turns = 1.1;
	const path = Array.from({ length: steps + 1 }, (_, i): HologramPoint => {
		const t = i / steps;
		const angle = Math.PI * 0.72 - t * turns * Math.PI * 2;
		const swell = 0.97 + 0.07 * t;
		return [
			Math.cos(angle) * (width / 2) * swell + wobble(seed, t * 2) * width * 0.008,
			Math.sin(angle) * (height / 2) * swell + wobble(seed + 5, t * 2) * height * 0.012,
			0,
		];
	});
	return [{ path }];
}

export const sketchedUnderline = (width: number, seed = 1): StrokeLine[] => [
	{
		path: handDrawn(
			[
				[-width / 2, 0, 0],
				[width / 2, width * 0.012, 0],
			],
			width * 0.008,
			seed,
		),
		span: [0, 0.6],
	},
	{
		path: handDrawn(
			[
				[width * 0.42, -width * 0.035, 0],
				[-width * 0.3, -width * 0.04, 0],
			],
			width * 0.008,
			seed + 4,
		),
		span: [0.62, 1],
	},
];

export function registrationMark([x, y, z]: HologramPoint, radius: number): StrokeLine[] {
	const ring = Array.from({ length: 21 }, (_, i): HologramPoint => {
		const angle = (i / 20) * Math.PI * 2;
		return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, z];
	});
	const arm = radius * 2.1;
	return [
		{ path: ring },
		{
			path: [
				[x - arm, y, z],
				[x + arm, y, z],
			],
		},
		{
			path: [
				[x, y - arm, z],
				[x, y + arm, z],
			],
		},
	];
}

export function overdrawnFrame(
	width: number,
	height: number,
	overshoot: number,
	center: HologramPoint = [0, 0, 0],
): StrokeLine[] {
	const [x, y, z] = center;
	const [w, h, o] = [width / 2, height / 2, overshoot];
	return [
		{
			path: [
				[x - w - o, y + h, z],
				[x + w + o, y + h, z],
			],
		},
		{
			path: [
				[x - w - o, y - h, z],
				[x + w + o, y - h, z],
			],
		},
		{
			path: [
				[x - w, y - h - o, z],
				[x - w, y + h + o, z],
			],
		},
		{
			path: [
				[x + w, y - h - o, z],
				[x + w, y + h + o, z],
			],
		},
	];
}

export function dashedRing(radius: number, center: HologramPoint = [0, 0, 0]): StrokeLine[] {
	const path = Array.from({ length: 73 }, (_, i): HologramPoint => {
		const angle = Math.PI / 2 - (i / 72) * Math.PI * 2;
		return [center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius, center[2]];
	});
	return [{ path, dashed: true }];
}

export const circle = (radius: number, steps = 40): HologramPoint[] =>
	Array.from({ length: steps + 1 }, (_, i): HologramPoint => {
		const angle = (i / steps) * Math.PI * 2;
		return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
	});

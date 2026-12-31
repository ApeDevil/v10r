import { circle, roundedOutline } from './hologram-paths.ts';
import type { Hologram, HologramPoint, LabelIcon, LabelLook, StrokeLine } from './hologram-talk.ts';

/** What a glasses lens can show lies far away from the stage, one picture beside the other. */
export const LENS_ALBUM: Record<'left' | 'right', HologramPoint> = { left: [100, 0, 0], right: [101, 0, 0] };

export const group = (id: string, at: HologramPoint, turn = 0, parent?: string): Hologram => ({
	id,
	...(parent ? { parent } : {}),
	at,
	turn,
	shape: { kind: 'group' },
});

export const slab = (
	id: string,
	parent: string,
	at: HologramPoint,
	size: HologramPoint,
	radius: number,
	lattice = false,
): Hologram => ({
	id,
	parent,
	at,
	shape: { kind: 'slab', size, radius, lattice },
});

export const label = (
	id: string,
	parent: string | undefined,
	at: HologramPoint,
	text: string,
	{
		height,
		maxWidth,
		look = 'name',
		align = 'center',
	}: { height: number; maxWidth: number; look?: LabelLook; align?: 'left' | 'center' },
): Hologram => ({
	id,
	...(parent ? { parent } : {}),
	at,
	tone: look === 'remark' ? 'light' : 'ivory',
	shape: { kind: 'label', text, height, maxWidth, look, align },
});

export const icon = (id: string, parent: string, at: HologramPoint, name: LabelIcon, size: number): Hologram => ({
	id,
	parent,
	at,
	tone: 'light',
	shape: { kind: 'icon', icon: name, size },
});

export const construction = (
	id: string,
	lines: readonly StrokeLine[],
	parent?: string,
	at: HologramPoint = [0, 0, 0],
): Hologram => ({
	id,
	...(parent ? { parent } : {}),
	at,
	tone: 'gold',
	shape: { kind: 'lines', lines },
});

export const strokes = (
	id: string,
	lines: readonly StrokeLine[],
	at: HologramPoint = [0, 0, 0],
	parent?: string,
): Hologram => ({
	id,
	...(parent ? { parent } : {}),
	at,
	tone: 'light',
	shape: { kind: 'stroke', lines },
});

export const vacancy = (
	id: string,
	parent: string,
	at: HologramPoint,
	width: number,
	height: number,
	radius: number,
): Hologram => ({
	id,
	parent,
	at,
	tone: 'light',
	shape: { kind: 'lines', lines: [{ path: roundedOutline(width, height, radius), dashed: true }] },
});

/** A flat outline on the ground of a drawing, with marks that cross at its corners. */
export function footprint(width: number, depth: number): { outline: StrokeLine[]; marks: StrokeLine[] } {
	const [w, d] = [width / 2, depth / 2];
	const corners: HologramPoint[] = [
		[-w, 0, d],
		[w, 0, d],
		[w, 0, -d],
		[-w, 0, -d],
	];
	const reach = Math.min(width, depth) * 0.3;
	return {
		outline: [{ path: [...corners, corners[0]] }],
		marks: corners.flatMap(([x, y, z], i): StrokeLine[] =>
			(
				[
					[1, 0, 0],
					[0, 1, 0],
					[0, 0, 1],
				] as const
			).map(([a, b, c]) => ({
				path: [
					[x - a * reach, y - b * reach, z - c * reach],
					[x + a * reach, y + b * reach, z + c * reach],
				],
				span: [i * 0.2, i * 0.2 + 0.4],
			})),
		),
	};
}

/** Rings around a touched point; they grow when they are resized and vanish when they fade. */
export const ripple = (id: string, parent: string | undefined, at: HologramPoint, radius: number): Hologram => ({
	id,
	...(parent ? { parent } : {}),
	at,
	scale: 0.1,
	tone: 'light',
	shape: {
		kind: 'lines',
		lines: [1, 0.68, 0.38].map((share): StrokeLine => ({ path: circle(radius * share), width: 0.0026 })),
	},
});

/** Light that trails behind something fast. */
export function speedStreaks(
	id: string,
	parent: string,
	size: HologramPoint,
	trail: HologramPoint,
	count: number,
): Hologram {
	const lines = Array.from({ length: count }, (_, i): StrokeLine => {
		const [a, b, c] = [0.618, 0.755, 0.57].map((step) => (0.5 + i * step) % 1);
		const [x, y, reach] = [(a - 0.5) * size[0] * 1.1, (b - 0.5) * size[1] * 1.7, 0.4 + 0.6 * c];
		return {
			path: [
				[x + trail[0] * reach, y + trail[1] * reach, trail[2] * reach],
				[x, y, -size[2] * (0.3 + c)],
			],
			streak: true,
			width: 0.002 + 0.007 * c * c,
		};
	});
	return { id, parent, at: [0, 0, 0], tone: 'cyan', shape: { kind: 'lines', lines } };
}

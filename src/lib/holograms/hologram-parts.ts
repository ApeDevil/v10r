import { circle, overdrawnFrame, roundedOutline } from './hologram-paths.ts';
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

export interface FeatureModule {
	id: string;
	name: string;
	icon: LabelIcon;
}

export const featureModule = (
	id: string,
	parent: string,
	at: HologramPoint,
	size: HologramPoint,
	{ name, icon: picture }: Pick<FeatureModule, 'name' | 'icon'>,
	roomForName = size[0] - size[1] * 1.4,
): Hologram[] => {
	const [w, h, d] = size;
	const front = d / 2 + 0.002;
	return [
		slab(id, parent, at, size, h * 0.2),
		icon(`${id}.icon`, id, [-w / 2 + h * 0.6, 0, front], picture, h * 0.6),
		label(`${id}.name`, id, [-w / 2 + h * 1.15, 0, front], name, {
			height: h * 0.4,
			maxWidth: roomForName,
			align: 'left',
		}),
	];
};

export function serverRack(
	id: string,
	at: HologramPoint,
	turn: number,
	name: string,
	modules: readonly FeatureModule[],
): Hologram[] {
	const [w, h, d] = RACK_SIZE;
	const crown = 0.1;
	const pitch = (h - crown - 0.025) / modules.length;
	return [
		group(id, at, turn),
		slab(`${id}.body`, id, [0, 0, 0], RACK_SIZE, 0.03, true),
		construction(
			`${id}.construction`,
			overdrawnFrame(w + 0.03, h + 0.03, 0.05).map((line, i) => ({ ...line, span: [i * 0.18, i * 0.18 + 0.4] })),
			id,
			[0, 0, d / 2 + 0.004],
		),
		label(`${id}.name`, id, [0, h / 2 - crown / 2, d / 2 + 0.004], name, { height: 0.046, maxWidth: w * 0.8 }),
		...modules.flatMap((module, i) =>
			featureModule(
				`${id}.${module.id}`,
				id,
				[0, h / 2 - crown - pitch * (i + 0.5), d * 0.28],
				[w * 0.84, pitch * 0.78, d * 0.5],
				module,
				w * 0.32,
			),
		),
	];
}
export const RACK_SIZE: HologramPoint = [0.42, 0.68, 0.24];

export function browserWindow(
	id: string,
	at: HologramPoint,
	turn: number,
	name: string,
	entries: readonly FeatureModule[],
): Hologram[] {
	const [w, h, d] = BROWSER_SIZE;
	const front = d / 2 + 0.004;
	const bar = h / 2 - 0.075;
	const edge = 0.02;
	const pitch = (h - 0.11) / entries.length;
	return [
		group(id, at, turn),
		slab(`${id}.body`, id, [0, 0, 0], BROWSER_SIZE, 0.045, true),
		construction(
			`${id}.construction`,
			overdrawnFrame(w + 0.03, h + 0.03, 0.05).map((line, i) => ({ ...line, span: [i * 0.18, i * 0.18 + 0.4] })),
			id,
			[0, 0, front],
		),
		{
			id: `${id}.bar`,
			parent: id,
			at: [0, 0, front],
			shape: {
				kind: 'lines',
				lines: [
					{
						path: [
							[-w / 2 + edge, bar, 0],
							[w / 2 - edge, bar, 0],
						],
						span: [0, 0.6],
					},
					{
						path: [
							[-w / 2 + 0.105, bar, 0],
							[-w / 2 + 0.105, -h / 2 + edge, 0],
						],
						span: [0.4, 1],
					},
				],
			},
		},
		icon(`${id}.lights`, id, [-w / 2 + 0.066, h / 2 - 0.038, front], 'lights', 0.075),
		label(`${id}.name`, id, [0.045, h / 2 - 0.039, front], name, { height: 0.04, maxWidth: w * 0.6 }),
		...entries.map((entry, i) =>
			icon(`${id}.entry.${entry.id}`, id, [-w / 2 + 0.053, bar - pitch * (i + 0.5) - 0.004, front], entry.icon, 0.05),
		),
		vacancy(`${id}.vacancy`, id, [BROWSER_ROOM[0], BROWSER_ROOM[1], front], 0.36, 0.29, 0.016),
	];
}
export const BROWSER_SIZE: HologramPoint = [0.56, 0.48, 0.075];
export const BROWSER_ROOM: HologramPoint = [0.052, -0.037, BROWSER_SIZE[2] / 2 + 0.03];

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

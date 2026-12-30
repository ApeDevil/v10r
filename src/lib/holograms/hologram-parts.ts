import { overdrawnFrame, roundedOutline } from './hologram-paths.ts';
import type { Hologram, HologramPoint, LabelIcon, LabelLook, StrokeLine } from './hologram-talk.ts';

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
		slab(id, parent, at, size, h * 0.16),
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
		slab(`${id}.body`, id, [0, 0, 0], RACK_SIZE, 0.018, true),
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
				[0, h / 2 - crown - pitch * (i + 0.5), 0.022],
				[w * 0.86, pitch * 0.76, d],
				module,
				w * 0.32,
			),
		),
	];
}
export const RACK_SIZE: HologramPoint = [0.42, 0.68, 0.17];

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
	const pitch = (h - 0.11) / entries.length;
	return [
		group(id, at, turn),
		slab(`${id}.body`, id, [0, 0, 0], BROWSER_SIZE, 0.024, true),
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
							[-w / 2, bar, 0],
							[w / 2, bar, 0],
						],
						span: [0, 0.6],
					},
					{
						path: [
							[-w / 2 + 0.105, bar, 0],
							[-w / 2 + 0.105, -h / 2, 0],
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
export const BROWSER_SIZE: HologramPoint = [0.56, 0.48, 0.045];
export const BROWSER_ROOM: HologramPoint = [0.052, -0.037, BROWSER_SIZE[2] / 2 + 0.03];

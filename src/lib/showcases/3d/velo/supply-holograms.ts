import {
	BROWSER_ROOM,
	BROWSER_SIZE,
	browserWindow,
	construction,
	type FeatureModule,
	footprint,
	group,
	icon,
	LENS_ALBUM,
	label,
	RACK_SIZE,
	ripple,
	serverRack,
	slab,
	speedStreaks,
	strokes,
} from '#lib/holograms/hologram-parts.ts';
import { overdrawnFrame, registrationMark, sketchedArrow } from '#lib/holograms/hologram-paths.ts';
import type { Hologram, HologramPoint, StrokeLine } from '#lib/holograms/hologram-talk.ts';
import type { SupplyArrangement } from './supply-stage.ts';

export const FEATURE_IDS = ['charts', 'maps', 'sheet', 'notes', 'search'] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

const FEATURE_ICONS: Record<FeatureId, FeatureModule['icon']> = {
	charts: 'chart',
	maps: 'map',
	sheet: 'sheet',
	notes: 'note',
	search: 'search',
};

export interface SupplyLabels {
	server: string;
	browser: string;
	request: string;
	copy: string;
	original: string;
	loaded: string;
	features: Record<FeatureId, string>;
}

export const SERVER = 'server';
export const BROWSER = 'browser';
export const STACK = 'stack';
export const COPY = 'copy';

export const STACK_SLAB: HologramPoint = [0.42, 0.115, 0.3];
export const STACK_PITCH = 0.13;
export const COPY_SIZE: HologramPoint = [0.27, 0.19, 0.08];
const TILE_SIZE: HologramPoint = [0.2, 0.115, 0.03];
const PANEL_SIZE: HologramPoint = [0.38, 0.29, 0.035];
const ROOM_FRONT = BROWSER_SIZE[2] / 2 + 0.012;
export const ROOM: HologramPoint = [BROWSER_ROOM[0], BROWSER_ROOM[1], ROOM_FRONT + 0.03];
const BAR_SHARES = [0.26, 0.42, 0.58, 0.78, 1];

export const stackSlab = (id: FeatureId) => `${STACK}.${id}`;
export const stackPlace = (id: FeatureId): HologramPoint => [
	0,
	STACK_SLAB[1] / 2 + STACK_PITCH * (FEATURE_IDS.length - 1 - FEATURE_IDS.indexOf(id)),
	0,
];

function stack(names: SupplyLabels['features']): Hologram[] {
	const [w, , d] = STACK_SLAB;
	return [
		group(STACK, [0, 0, 0]),
		...FEATURE_IDS.toReversed().flatMap((id): Hologram[] => [
			slab(stackSlab(id), STACK, stackPlace(id), STACK_SLAB, 0.032),
			...([['side', [-w / 2 - 0.002, 0, 0], -Math.PI / 2, d]] as const).flatMap(
				([face, at, turn, wide]): Hologram[] => {
					const place = `${stackSlab(id)}.${face}`;
					return [
						group(place, at, turn, stackSlab(id)),
						icon(`${place}.icon`, place, [-wide / 2 + 0.065, 0, 0], FEATURE_ICONS[id], 0.056),
						label(`${place}.name`, place, [-wide / 2 + 0.108, 0, 0], names[id], {
							height: 0.044,
							maxWidth: wide - 0.14,
							align: 'left',
						}),
					];
				},
			),
		]),
	];
}

function thoughts(feature: FeatureId): Hologram[] {
	const rows = [0.24, 0, -0.24];
	return [
		group('thought.all', LENS_ALBUM.left),
		...rows.flatMap((y, i): Hologram[] => [
			{ ...slab(`thought.all.${i}`, 'thought.all', [0, y, 0], [0.66, 0.2, 0.12], 0.05), turn: 0.35 },
			icon(`thought.all.${i}.dots`, `thought.all.${i}`, [-0.18, 0, 0.065], 'dots', 0.16),
		]),
		group('thought.one', LENS_ALBUM.right),
		{ ...slab('thought.one.body', 'thought.one', [0, 0, 0], [0.78, 0.62, 0.12], 0.08), turn: -0.3 },
		icon('thought.one.icon', 'thought.one.body', [0, 0, 0.065], FEATURE_ICONS[feature], 0.46),
	];
}

function openedPicture(feature: FeatureId): Hologram[] {
	const [w, h] = [PANEL_SIZE[0] * 0.76, PANEL_SIZE[1] * 0.68];
	const front = PANEL_SIZE[2] / 2 + 0.004;
	if (feature === 'charts')
		return BAR_SHARES.map((share, i) => {
			const height = h * share;
			const bar = slab(
				`opened.${i}`,
				'opened',
				[-w / 2 + (i + 0.5) * (w / BAR_SHARES.length), -h / 2 + height / 2, front + 0.008],
				[w / BAR_SHARES.length / 1.4, height, 0.024],
				0.005,
			);
			return bar.shape.kind === 'slab' ? { ...bar, shape: { ...bar.shape, lit: true } } : bar;
		});
	const across = (y: number, from: number, to: number): StrokeLine => ({
		path: [
			[from * w, y * h, 0],
			[to * w, y * h, 0],
		],
	});
	const down = (x: number): StrokeLine => ({
		path: [
			[x * w, h / 2, 0],
			[x * w, -h / 2, 0],
		],
	});
	const lines: Record<Exclude<FeatureId, 'charts'>, StrokeLine[]> = {
		maps: [
			{
				path: [
					[-0.5, -0.3],
					[-0.2, 0.1],
					[0.05, -0.12],
					[0.3, 0.32],
					[0.5, 0.2],
				].map(([x, y]): HologramPoint => [x * w, y * h, 0]),
			},
			...registrationMark([0.3 * w, 0.32 * h, 0], 0.022),
			...registrationMark([-0.2 * w, 0.1 * h, 0], 0.014),
		],
		sheet: [-0.5, -0.25, 0, 0.25, 0.5].flatMap((s) => [across(s, -0.5, 0.5), down(s)]),
		notes: [0.42, 0.21, 0, -0.21, -0.42].map((y, i) => across(y, -0.5, [0.1, 0.5, 0.42, 0.5, 0.2][i])),
		search: [
			...overdrawnFrame(w, h * 0.26, 0, [0, h * 0.37, 0]),
			...[0.02, -0.2, -0.42].map((y, i) => across(y, -0.5, [0.4, 0.5, 0.25][i])),
		],
	};
	return [
		{
			id: 'opened.0',
			parent: 'opened',
			at: [0, 0, front],
			tone: 'light',
			shape: {
				kind: 'lines',
				lines: lines[feature].map((line, i, all) => ({
					...line,
					width: 0.006,
					span: [(i / all.length) * 0.5, (i / all.length) * 0.5 + 0.5],
				})),
			},
		},
	];
}

export const openedParts = (feature: FeatureId) =>
	feature === 'charts' ? BAR_SHARES.map((_, i) => `opened.${i}`) : ['opened.0'];

export function supplyHolograms(
	words: SupplyLabels,
	title: string,
	feature: FeatureId,
	plan: SupplyArrangement,
): Hologram[] {
	const modules = FEATURE_IDS.map((id): FeatureModule => ({ id, name: words.features[id], icon: FEATURE_ICONS[id] }));
	const base = footprint(RACK_SIZE[0], RACK_SIZE[2]);
	const [copyWidth, copyHeight, copyDepth] = COPY_SIZE;
	const drawnNear = (at: { place: HologramPoint; turn: number; scale: number }, id: string) => (hologram: Hologram) =>
		hologram.id === id ? { ...hologram, at: at.place, turn: at.turn, scale: at.scale } : hologram;
	const half = plan.loaded.width / 2;
	return [
		...stack(words.features),
		{
			id: 'surprise',
			at: [0, 0, 0],
			tone: 'ivory',
			shape: {
				kind: 'lines',
				lines: [2.62, 2.2, 1.78].map((angle, i): StrokeLine => {
					const [x, y] = [Math.cos(angle), Math.sin(angle)];
					return {
						path: [
							[x * 0.05, y * 0.05, 0],
							[x * (0.1 + (i % 2) * 0.02), y * (0.1 + (i % 2) * 0.02), 0],
						],
						width: 0.011,
					};
				}),
			},
		},
		...thoughts(feature),
		...serverRack(SERVER, plan.server.at, plan.server.turn, words.server, modules).map(
			drawnNear(plan.serverNear, SERVER),
		),
		construction(`${SERVER}.base`, base.outline, SERVER, [0, -RACK_SIZE[1] / 2, 0]),
		construction(`${SERVER}.marks`, base.marks, SERVER, [0, -RACK_SIZE[1] / 2, 0]),
		label(`${SERVER}.original`, `${SERVER}.${feature}`, [-0.35, 0, 0.02], words.original, {
			height: 0.04,
			maxWidth: 0.15,
			look: 'remark',
		}),
		...browserWindow(BROWSER, plan.browser.at, plan.browser.turn, words.browser, modules).map(
			drawnNear(plan.browserNear, BROWSER),
		),
		slab(`${BROWSER}.tile`, BROWSER, [ROOM[0], ROOM[1], ROOM_FRONT + 0.015], TILE_SIZE, 0.02),
		icon(`${BROWSER}.tile.icon`, `${BROWSER}.tile`, [-0.058, 0, 0.017], FEATURE_ICONS[feature], 0.06),
		label(`${BROWSER}.tile.name`, `${BROWSER}.tile`, [-0.018, 0, 0.017], words.features[feature], {
			height: 0.036,
			maxWidth: 0.105,
			align: 'left',
		}),
		ripple('ripple', `${BROWSER}.tile`, [-TILE_SIZE[0] / 2 + 0.012, -0.018, 0.02], 0.085),
		{
			...construction('request', sketchedArrow(plan.request.from, plan.request.to, plan.request.rise, 0.09, 2)),
			shape: {
				kind: 'lines',
				lines: sketchedArrow(plan.request.from, plan.request.to, plan.request.rise, 0.09, 2).map((line) => ({
					...line,
					width: 0.008,
				})),
			},
		},
		label('request.name', undefined, plan.request.label, words.request, {
			height: 0.075,
			maxWidth: 0.6,
			look: 'remark',
		}),
		group(COPY, [0, 0, 0]),
		slab(`${COPY}.body`, COPY, [0, 0, 0], COPY_SIZE, 0.035),
		icon(`${COPY}.icon`, COPY, [0, 0, copyDepth / 2 + 0.003], FEATURE_ICONS[feature], copyHeight * 0.72),
		label(`${COPY}.tag`, COPY, [0, copyHeight / 2 + 0.045, 0], words.copy, {
			height: 0.045,
			maxWidth: copyWidth * 1.2,
			look: 'remark',
		}),
		speedStreaks(`${COPY}.streaks`, COPY, COPY_SIZE, [-0.95, -0.07, -0.42], 36),
		group('opened', [ROOM[0], ROOM[1], ROOM_FRONT + PANEL_SIZE[2] / 2], 0, BROWSER),
		slab('opened.panel', 'opened', [0, 0, 0], PANEL_SIZE, 0.024),
		...openedPicture(feature),
		slab('reopen', 'opened', [PANEL_SIZE[0] / 2 - 0.01, PANEL_SIZE[1] / 2 - 0.005, 0.045], [0.086, 0.086, 0.02], 0.043),
		icon('reopen.icon', 'reopen', [0, 0, 0.013], 'reopen', 0.06),
		label('loaded', undefined, plan.loaded.at, words.loaded, {
			height: plan.loaded.height,
			maxWidth: plan.loaded.width,
			look: 'remark',
		}),
		construction(
			'loaded.lines',
			[-1, 1].map((side) => ({
				path: [
					[side * (half + 0.04), 0, 0],
					[side * (half + 0.24), 0, 0],
				],
				width: 0.003,
			})),
			undefined,
			plan.loaded.at,
		),
		label('title', undefined, plan.title.at, title, { height: 0.12, maxWidth: plan.title.width, look: 'title' }),
		construction(
			'title.lines',
			[0.12, -0.12].map((y) => ({
				path: [
					[-plan.title.width / 2, y, 0],
					[plan.title.width / 2, y, 0],
				],
				width: 0.003,
			})),
			undefined,
			plan.title.at,
		),
		strokes(
			'annotation',
			sketchedArrow(plan.annotation.from, plan.annotation.to, plan.annotation.rise, 0.07, 5).map((line) => ({
				...line,
				width: 0.012,
			})),
		),
	];
}

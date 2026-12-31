import {
	construction,
	footprint,
	group,
	icon,
	LENS_ALBUM,
	label,
	ripple,
	slab,
	speedStreaks,
	vacancy,
} from '#lib/holograms/hologram-parts.ts';
import { overdrawnFrame, registrationMark, sketchedArrow } from '#lib/holograms/hologram-paths.ts';
import type { Hologram, HologramPoint, LabelIcon, StrokeLine } from '#lib/holograms/hologram-talk.ts';
import { FEATURE_IDS, type FeatureId, featureCardOf, featureNameOf, moduleOf } from './supply-features.ts';
import type { Standing, SupplyArrangement } from './supply-stage.ts';

const FEATURE_ICONS: Record<FeatureId, LabelIcon> = {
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
	upFront: string;
	onDemand: string;
	motto: string;
	features: Record<FeatureId, string>;
}

export const SERVER = 'server';
export const BROWSER = 'browser';
export const COPY = 'copy';

export const MODULE_SIZE: HologramPoint = [0.42, 0.115, 0.22];
const MODULE_RADIUS = 0.024;
const STACK_PITCH = 0.128;
export const RACK_SIZE: HologramPoint = [0.54, 0.96, 0.34];
const RACK_CROWN = 0.13;
const RACK_PITCH = 0.158;
export const WINDOW_SIZE: HologramPoint = [1.04, 0.8, 0.07];
const WINDOW_BAR = 0.1;
const NAMES_WIDTH = 0.38;
const ROW_PITCH = 0.128;
const CARD_SIZE: HologramPoint = [NAMES_WIDTH - 0.03, 0.108, 0.012];
const FACE = WINDOW_SIZE[2] / 2 + 0.004;
const PANE: HologramPoint = [NAMES_WIDTH / 2, -WINDOW_BAR / 2, FACE];
const PANE_SIZE = [WINDOW_SIZE[0] - NAMES_WIDTH - 0.08, WINDOW_SIZE[1] - WINDOW_BAR - 0.08] as const;
export const DOCK: HologramPoint = [PANE[0], PANE[1], FACE + MODULE_SIZE[2] / 2];
const PANEL_SIZE: HologramPoint = [PANE_SIZE[0] - 0.03, PANE_SIZE[1] - 0.03, 0.035];
const BAR_SHARES = [0.26, 0.42, 0.58, 0.78, 1];

export const stackHeight = (id: FeatureId) =>
	MODULE_SIZE[1] / 2 + STACK_PITCH * (FEATURE_IDS.length - 1 - FEATURE_IDS.indexOf(id));
export const slotOf = (id: FeatureId): HologramPoint => [
	0,
	RACK_SIZE[1] / 2 - RACK_CROWN - RACK_PITCH * (FEATURE_IDS.indexOf(id) + 0.5),
	0.05,
];
export const rowOf = (id: FeatureId): HologramPoint => [
	-WINDOW_SIZE[0] / 2 + 0.03 + NAMES_WIDTH / 2,
	WINDOW_SIZE[1] / 2 - WINDOW_BAR - 0.035 - ROW_PITCH * (FEATURE_IDS.indexOf(id) + 0.5),
	FACE,
];

/** Where a place on something that stands on the stage is in the room. */
export const onto = ({ at, turn, scale }: Standing, [x, y, z]: HologramPoint): HologramPoint => [
	at[0] + (x * Math.cos(turn) + z * Math.sin(turn)) * scale,
	at[1] + y * scale,
	at[2] + (z * Math.cos(turn) - x * Math.sin(turn)) * scale,
];

const signed = (id: string, name: string, picture: LabelIcon, z: number): Hologram[] => [
	icon(`${id}.icon`, id, [-0.138, 0, z], picture, 0.066),
	label(`${id}.name`, id, [-0.078, 0, z], name, { height: 0.052, maxWidth: 0.26, align: 'left' }),
];

const module = (id: string, name: string, picture: LabelIcon, at: HologramPoint = [0, 0, 0]) => [
	group(id, at),
	slab(`${id}.body`, id, [0, 0, 0], MODULE_SIZE, MODULE_RADIUS),
	...signed(id, name, picture, MODULE_SIZE[2] / 2 + 0.003),
];

function thoughts(feature: FeatureId): Hologram[] {
	const rows = [0.32, 0.16, 0, -0.16, -0.32];
	return [
		group('thought.all', LENS_ALBUM.left),
		...rows.map((y, i) => slab(`thought.all.${i}`, 'thought.all', [0, y, 0], [0.6, 0.12, 0.1], 0.03)),
		group('thought.one', LENS_ALBUM.right),
		slab('thought.one.body', 'thought.one', [0, 0, 0], [0.74, 0.5, 0.1], 0.07),
		icon('thought.one.icon', 'thought.one.body', [0, 0, 0.06], FEATURE_ICONS[feature], 0.4),
	];
}

function server(name: string, { at, turn, scale }: Standing): Hologram[] {
	const [w, h, d] = RACK_SIZE;
	const base = footprint(w, d);
	const drawer = RACK_PITCH;
	return [
		{ ...group(SERVER, at, turn), scale },
		construction(`${SERVER}.anchor`, registrationMark([-w / 2, 0, d / 2], 0.045), SERVER, [0, -h / 2, 0]),
		construction(`${SERVER}.base`, base.outline, SERVER, [0, -h / 2, 0]),
		construction(`${SERVER}.marks`, base.marks, SERVER, [0, -h / 2, 0]),
		slab(`${SERVER}.body`, SERVER, [0, 0, 0], RACK_SIZE, 0.03, true),
		construction(
			`${SERVER}.guides`,
			FEATURE_IDS.slice(1).map((_, i): StrokeLine => {
				const y = h / 2 - RACK_CROWN - drawer * (i + 1);
				return {
					path: [
						[-w / 2 - 0.05, y, 0],
						[w / 2 + 0.05, y, 0],
					],
					width: 0.0016,
					span: [i * 0.18, i * 0.18 + 0.4],
				};
			}),
			SERVER,
			[0, 0, d / 2 + 0.004],
		),
		label(`${SERVER}.name`, SERVER, [0, h / 2 - RACK_CROWN / 2, d / 2 + 0.004], name, {
			height: 0.06,
			maxWidth: w * 0.8,
		}),
		{
			id: `${SERVER}.lamps`,
			parent: SERVER,
			at: [0, 0, d / 2 + 0.004],
			tone: 'light',
			shape: {
				kind: 'lines',
				lines: FEATURE_IDS.map((_, i): StrokeLine => {
					const y = h / 2 - RACK_CROWN - drawer * (i + 0.5);
					return {
						path: [
							[w / 2 - 0.032, y - 0.03, 0],
							[w / 2 - 0.032, y + 0.03, 0],
						],
						width: 0.008,
						span: [i * 0.18, i * 0.18 + 0.2],
					};
				}),
			},
		},
	];
}

function browserWindow(names: SupplyLabels, { at, turn, scale }: Standing): Hologram[] {
	const [w, h] = WINDOW_SIZE;
	const bar = h / 2 - WINDOW_BAR;
	return [
		{ ...group(BROWSER, at, turn), scale },
		construction(
			`${BROWSER}.frame`,
			overdrawnFrame(w + 0.04, h + 0.04, 0.07).map((line, i) => ({ ...line, span: [i * 0.2, i * 0.2 + 0.4] })),
			BROWSER,
			[0, 0, FACE],
		),
		slab(`${BROWSER}.body`, BROWSER, [0, 0, 0], WINDOW_SIZE, 0.05, true),
		{
			id: `${BROWSER}.bar`,
			parent: BROWSER,
			at: [0, 0, FACE],
			shape: {
				kind: 'lines',
				lines: [
					{
						path: [
							[-w / 2 + 0.02, bar, 0],
							[w / 2 - 0.02, bar, 0],
						],
					},
				],
			},
		},
		icon(`${BROWSER}.lights`, BROWSER, [-w / 2 + 0.1, h / 2 - WINDOW_BAR / 2, FACE], 'lights', 0.095),
		label(`${BROWSER}.name`, BROWSER, [0.02, h / 2 - WINDOW_BAR / 2, FACE], names.browser, {
			height: 0.056,
			maxWidth: w * 0.5,
		}),
		vacancy(`${BROWSER}.vacancy`, BROWSER, PANE, PANE_SIZE[0], PANE_SIZE[1], 0.024),
	];
}

function openedPicture(feature: FeatureId): Hologram[] {
	const [w, h] = [PANEL_SIZE[0] * 0.78, PANEL_SIZE[1] * 0.66];
	const front = PANEL_SIZE[2] / 2 + 0.004;
	if (feature === 'charts')
		return [
			...BAR_SHARES.map((share, i): Hologram => {
				const height = h * share;
				return {
					id: `opened.${i}`,
					parent: 'opened',
					at: [-w / 2 + (i + 0.5) * (w / BAR_SHARES.length), -h / 2 + height / 2, front + 0.02],
					shape: {
						kind: 'slab',
						size: [w / BAR_SHARES.length / 1.45, height, 0.05],
						radius: 0.01,
						lit: true,
					},
				};
			}),
		];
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
			...registrationMark([0.3 * w, 0.32 * h, 0], 0.036),
			...registrationMark([-0.2 * w, 0.1 * h, 0], 0.024),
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
					width: 0.01,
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
	const { request, tally } = plan;
	const remark = (id: string, parent: string, at: HologramPoint, text: string, height = 0.055, maxWidth = 0.4) =>
		label(id, parent, at, text, { height, maxWidth, look: 'remark' });
	return [
		...thoughts(feature),
		...server(words.server, plan.serverNear),
		...browserWindow(words, plan.browser),
		...FEATURE_IDS.flatMap((id) => module(moduleOf(id), words.features[id], FEATURE_ICONS[id])),
		remark('original', moduleOf(feature), [plan.originalAt, 0, MODULE_SIZE[2] / 2], words.original),
		...FEATURE_IDS.flatMap((id) => [
			group(featureNameOf(id), [0, 0, 0]),
			slab(featureCardOf(id), featureNameOf(id), [0, 0, 0.002], CARD_SIZE, 0.02),
			...signed(featureNameOf(id), words.features[id], FEATURE_ICONS[id], 0.01),
		]),
		ripple('ripple', featureCardOf(feature), [0.06, 0, 0.01], 0.09),
		construction(
			'request',
			sketchedArrow(request.from, request.to, request.rise, 0.1, 2).map((line) => ({ ...line, width: 0.011 })),
		),
		label('request.name', undefined, request.label, words.request, { height: 0.085, maxWidth: 0.6, look: 'remark' }),
		...module(COPY, words.features[feature], FEATURE_ICONS[feature]),
		remark(`${COPY}.tag`, COPY, [0, MODULE_SIZE[1] / 2 + 0.05, 0], words.copy),
		speedStreaks(`${COPY}.streaks`, COPY, MODULE_SIZE, [-1, -0.03, 0.05], 26),
		ripple('landing', BROWSER, [PANE[0], PANE[1], FACE + 0.02], 0.34),
		group('opened', [PANE[0], PANE[1], FACE + PANEL_SIZE[2] / 2], 0, BROWSER),
		slab('opened.panel', 'opened', [0, 0, 0], PANEL_SIZE, 0.03),
		...openedPicture(feature),
		label('loaded', undefined, plan.loaded.at, words.loaded, {
			height: plan.loaded.height,
			maxWidth: plan.loaded.width,
			look: 'remark',
		}),
		label('tally.all', undefined, tally.all, words.upFront, { height: 0.085, maxWidth: 1.1, look: 'remark' }),
		label('tally.one', undefined, tally.one, words.onDemand, { height: 0.085, maxWidth: 1.1, look: 'remark' }),
		label('motto', undefined, plan.motto.at, words.motto, {
			height: plan.motto.height,
			maxWidth: plan.motto.width,
			look: 'title',
		}),
		label(
			'title',
			undefined,
			[plan.motto.at[0], plan.motto.at[1] - plan.motto.height * 1.35, plan.motto.at[2]],
			title,
			{ height: plan.motto.height * 0.48, maxWidth: plan.motto.width, look: 'name' },
		),
	];
}

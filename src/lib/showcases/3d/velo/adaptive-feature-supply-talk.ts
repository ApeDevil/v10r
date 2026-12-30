import {
	BROWSER_ROOM,
	BROWSER_SIZE,
	browserWindow,
	construction,
	type FeatureModule,
	featureModule,
	label,
	RACK_SIZE,
	serverRack,
	slab,
	strokes,
} from '#lib/holograms/hologram-parts.ts';
import {
	along,
	dashedRing,
	overdrawnFrame,
	registrationMark,
	sketchedArrow,
	sketchedCircle,
	sketchedUnderline,
} from '#lib/holograms/hologram-paths.ts';
import {
	type BeatPlan,
	type Gesture,
	type Hologram,
	type HologramPoint,
	type HologramTalk,
	type StrokeLine,
	talkOf,
} from '#lib/holograms/hologram-talk.ts';

export const FEATURE_IDS = ['charts', 'maps', 'sheet', 'notes', 'search'] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

const FEATURE_ICONS: Record<FeatureId, FeatureModule['icon']> = {
	charts: 'chart',
	maps: 'map',
	sheet: 'sheet',
	notes: 'note',
	search: 'search',
};

export const SUPPLY_BEATS = [
	'question',
	'places',
	'modules',
	'request',
	'match',
	'transfer',
	'available',
	'saving',
	'clear',
] as const;
export type SupplyBeat = (typeof SUPPLY_BEATS)[number];

export interface SupplyTalkWords {
	title: string;
	server: string;
	browser: string;
	request: string;
	copy: string;
	original: string;
	remark: string;
	features: Record<FeatureId, string>;
	captions: Record<SupplyBeat, string>;
}

export type Composition = 'wide' | 'tall';

interface Arrangement {
	rack: HologramPoint;
	rackTurn: number;
	browser: HologramPoint;
	browserTurn: number;
	nearby: HologramPoint;
	title: HologramPoint;
	titleWidth: number;
	remark: HologramPoint;
	remarkWidth: number;
	ring: HologramPoint;
	floor: HologramPoint;
	request: readonly [HologramPoint, HologramPoint];
	requestRise: number;
	requestLabel: HologramPoint;
	supply: readonly [HologramPoint, HologramPoint];
	supplyRise: number;
	halfway: HologramPoint;
}

const ARRANGEMENTS: Record<Composition, Arrangement> = {
	wide: {
		rack: [-0.1, 1.06, -0.16],
		rackTurn: 0.42,
		browser: [0.73, 1.1, -0.16],
		browserTurn: -0.34,
		nearby: [0.27, 1.16, 0.02],
		title: [0.33, 1.7, -0.16],
		titleWidth: 1.1,
		remark: [0.24, 0.63, 0.02],
		remarkWidth: 0.82,
		ring: [0.33, 1.08, -0.2],
		floor: [0.33, 0.7, -0.1],
		request: [
			[0.52, 1.36, 0],
			[0.17, 1.36, 0],
		],
		requestRise: 0.06,
		requestLabel: [0.34, 1.47, 0],
		supply: [
			[0.18, 0.86, 0.02],
			[0.5, 0.88, 0.02],
		],
		supplyRise: -0.05,
		halfway: [0.275, 1.07, -0.02],
	},
	tall: {
		rack: [0.32, 0.75, -0.16],
		rackTurn: 0.26,
		browser: [0.27, 1.77, -0.16],
		browserTurn: -0.16,
		nearby: [0.3, 1.45, 0.02],
		title: [0, 2.17, -0.16],
		titleWidth: 0.98,
		remark: [0.2, 0.33, 0.02],
		remarkWidth: 0.6,
		ring: [0.3, 1.27, -0.2],
		floor: [0.3, 0.4, -0.1],
		request: [
			[0.14, 1.5, 0],
			[0.14, 1.14, 0],
		],
		requestRise: 0,
		requestLabel: [0.26, 1.33, 0],
		supply: [
			[0.47, 1.13, 0.02],
			[0.47, 1.49, 0.02],
		],
		supplyRise: 0,
		halfway: [0.3, 1.29, 0.02],
	},
};

const RACK = 'server';
const BROWSER = 'browser';
const COPY = 'copy';
const COPY_SIZE: HologramPoint = [0.27, 0.1, 0.085];
const NEARBY_SCALE = 0.6;
const COPY_GRIP: HologramPoint = [-COPY_SIZE[0] / 2, 0, COPY_SIZE[2] / 2];
const OPENED_WIDTH = 0.36;
const OPENED_HEIGHT = 0.29;
const BAR_SHARES = [0.34, 0.52, 0.44, 0.72, 0.95];

const platform = (width: number, depth: number): StrokeLine[] => {
	const [w, d] = [width / 2, depth / 2];
	const rows = [-1, -0.5, 0, 0.5, 1].map(
		(z): StrokeLine => ({
			path: [
				[-w, 0, z * d],
				[w, 0, z * d],
			],
		}),
	);
	const columns = Array.from({ length: 9 }, (_, i): StrokeLine => {
		const x = -w + (i / 8) * width;
		return {
			path: [
				[x, 0, -d],
				[x, 0, d],
			],
		};
	});
	return [...rows, ...columns].map((line, i, all) => ({
		...line,
		width: 0.0011,
		span: [(i / all.length) * 0.6, (i / all.length) * 0.6 + 0.4],
	}));
};

function openedFeature(feature: FeatureId): Hologram[] {
	const place: HologramPoint = [BROWSER_ROOM[0], BROWSER_ROOM[1], BROWSER_SIZE[2] / 2 + 0.008];
	const [w, h] = [OPENED_WIDTH * 0.8, OPENED_HEIGHT * 0.72];
	if (feature === 'charts')
		return BAR_SHARES.map((share, i) => {
			const height = h * share;
			return slab(
				`opened.${i}`,
				BROWSER,
				[place[0] - w / 2 + (i + 0.5) * (w / BAR_SHARES.length), place[1] - h / 2 + height / 2, place[2] + 0.02],
				[w / BAR_SHARES.length / 1.55, height, 0.035],
				0.005,
			);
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
			parent: BROWSER,
			at: place,
			tone: 'light',
			shape: {
				kind: 'lines',
				lines: lines[feature].map((line, i, all) => ({
					...line,
					span: [(i / all.length) * 0.5, (i / all.length) * 0.5 + 0.5],
				})),
			},
		},
	];
}

function holograms(words: SupplyTalkWords, feature: FeatureId, plan: Arrangement): Hologram[] {
	const modules = FEATURE_IDS.map((id): FeatureModule => ({ id, name: words.features[id], icon: FEATURE_ICONS[id] }));
	const titleFrame = [
		...overdrawnFrame(plan.titleWidth + 0.08, 0.17, 0.04),
		...registrationMark([-plan.titleWidth / 2 - 0.04, 0.085, 0], 0.014),
		...registrationMark([plan.titleWidth / 2 + 0.04, 0.085, 0], 0.014),
	];
	const half = plan.remarkWidth / 2;
	const [rackHeight, share] = [RACK_SIZE[1], (RACK_SIZE[1] - 0.125) / FEATURE_IDS.length];
	const requestedAt = FEATURE_IDS.indexOf(feature);
	const bracketX = -RACK_SIZE[0] / 2 - 0.035;
	return [
		construction('floor', platform(1.35, 0.42), undefined, plan.floor),
		construction(
			'ring',
			[
				...dashedRing(0.4),
				{
					path: [
						[-0.46, 0, 0],
						[0.46, 0, 0],
					],
					dashed: true,
				},
				{
					path: [
						[0, 0.46, 0],
						[0, -0.46, 0],
					],
					dashed: true,
				},
			],
			undefined,
			plan.ring,
		),
		construction('title.frame', titleFrame, undefined, plan.title),
		label('title', undefined, plan.title, words.title, { height: 0.088, maxWidth: plan.titleWidth, look: 'title' }),
		...serverRack(RACK, plan.rack, plan.rackTurn, words.server, modules),
		...browserWindow(BROWSER, plan.browser, plan.browserTurn, words.browser, modules),
		strokes('request', sketchedArrow(plan.request[0], plan.request[1], plan.requestRise, 0.055, 2)),
		label('request.name', undefined, plan.requestLabel, words.request, {
			height: 0.036,
			maxWidth: 0.3,
			look: 'remark',
		}),
		strokes(
			'match',
			sketchedCircle(RACK_SIZE[0] * 1.06, 0.18, 3),
			[0, rackHeight / 2 - 0.1 - share * (requestedAt + 0.5), 0.125],
			RACK,
		),
		label('original', `${RACK}.${feature}`, [0.116, 0, RACK_SIZE[2] / 2 + 0.003], words.original, {
			height: 0.025,
			maxWidth: 0.09,
			look: 'remark',
		}),
		...featureModule(COPY, '', [0, 0, 0], COPY_SIZE, modules[requestedAt]).map((part) =>
			part.id === COPY ? withoutParent(part) : part,
		),
		label(`${COPY}.tag`, COPY, [0, COPY_SIZE[1] / 2 + 0.034, COPY_SIZE[2] / 2], words.copy, {
			height: 0.034,
			maxWidth: 0.3,
			look: 'remark',
		}),
		strokes('supply', sketchedArrow(plan.supply[0], plan.supply[1], plan.supplyRise, 0.06, 5)),
		...openedFeature(feature),
		construction(
			'saving',
			FEATURE_IDS.flatMap((_, i): StrokeLine[] => {
				if (i === requestedAt) return [];
				const y = rackHeight / 2 - 0.1 - share * (i + 0.5);
				return [
					{
						path: [
							[bracketX, y + share * 0.4, 0],
							[bracketX, y - share * 0.4, 0],
						],
					},
					{
						path: [
							[bracketX, y + share * 0.4, 0],
							[bracketX + 0.022, y + share * 0.4, 0],
						],
					},
					{
						path: [
							[bracketX, y - share * 0.4, 0],
							[bracketX + 0.022, y - share * 0.4, 0],
						],
					},
				];
			}),
			RACK,
			[0, 0, RACK_SIZE[2] / 2 + 0.02],
		),
		label('remark', undefined, plan.remark, words.remark, { height: 0.05, maxWidth: plan.remarkWidth, look: 'remark' }),
		construction(
			'remark.marks',
			[-1, 1].flatMap((side) => [
				...registrationMark([side * (half + 0.07), 0, 0], 0.012),
				{
					path: [
						[side * (half + 0.01), 0, 0],
						[side * (half + 0.07), 0, 0],
					],
				},
			]),
			undefined,
			plan.remark,
		),
		strokes('remark.line', sketchedUnderline(0.48, 4), [plan.remark[0], plan.remark[1] - 0.045, plan.remark[2]]),
	];
}

function withoutParent({ parent: _, ...hologram }: Hologram): Hologram {
	return hologram;
}

const onto = (at: HologramPoint, turn: number, [x, y, z]: HologramPoint): HologramPoint => [
	at[0] + x * Math.cos(turn) + z * Math.sin(turn),
	at[1] + y,
	at[2] + z * Math.cos(turn) - x * Math.sin(turn),
];

const quiet = (target: string, at: number, seconds: number): Gesture => ({
	do: 'draw',
	target,
	byHand: false,
	at,
	for: seconds,
});

function beatPlans(words: SupplyTalkWords, feature: FeatureId, plan: Arrangement): BeatPlan[] {
	const module = `${RACK}.${feature}`;
	const others = FEATURE_IDS.filter((id) => id !== feature).map((id) => `${RACK}.${id}`);
	const opened = feature === 'charts' ? BAR_SHARES.map((_, i) => `opened.${i}`) : ['opened.0'];
	const room = onto(plan.browser, plan.browserTurn, BROWSER_ROOM);
	const beats: Record<SupplyBeat, Omit<BeatPlan, 'id' | 'caption'>> = {
		question: {
			seconds: 3.6,
			gestures: [{ do: 'retrieve', at: 0.5, for: 2.4 }, quiet('title.frame', 1.6, 1.6), quiet('title', 2.1, 1.1)],
		},
		places: {
			seconds: 7.8,
			gestures: [
				quiet('floor', 0, 2.2),
				quiet('ring', 0.4, 2.4),
				quiet(`${RACK}.construction`, 0, 1.4),
				{ do: 'draw', target: `${RACK}.body`, at: 0.7, for: 2.6 },
				quiet(`${RACK}.name`, 2.5, 0.7),
				{ do: 'draw', target: `${BROWSER}.body`, at: 3.5, for: 2.2 },
				{ do: 'sweep', from: plan.nearby, to: along(plan.nearby, plan.browser, 0.35), at: 5.5, for: 0.8 },
				{ do: 'move', target: BROWSER, to: plan.browser, at: 5.6, for: 1.2 },
				{ do: 'turn', target: BROWSER, to: plan.browserTurn, at: 5.6, for: 1.2 },
				{ do: 'resize', target: BROWSER, to: 1, at: 5.6, for: 1.2 },
				quiet(`${BROWSER}.construction`, 6.5, 1.2),
				quiet(`${BROWSER}.bar`, 6.2, 0.9),
				quiet(`${BROWSER}.lights`, 6.5, 0.5),
				quiet(`${BROWSER}.name`, 6.6, 0.7),
			],
		},
		modules: {
			seconds: 6.2,
			gestures: [
				...FEATURE_IDS.flatMap((id, i): Gesture[] => [
					quiet(`${RACK}.${id}`, 0.5 + i * 0.28, 0.9),
					quiet(`${RACK}.${id}.icon`, 0.9 + i * 0.28, 0.5),
					quiet(`${RACK}.${id}.name`, 1 + i * 0.28, 0.5),
					quiet(`${BROWSER}.entry.${id}`, 3.7 + i * 0.14, 0.5),
				]),
				{ do: 'touch', target: `${RACK}.${FEATURE_IDS[0]}`, offset: [0.12, 0.02, 0.1], at: 0.7, for: 0.2 },
				{ do: 'touch', target: `${RACK}.${FEATURE_IDS[4]}`, offset: [0.12, 0, 0.1], at: 2.2, for: 0.3 },
				quiet(`${BROWSER}.vacancy`, 4.4, 1.2),
				{ do: 'fade', targets: ['ring'], to: 0.35, at: 0, for: 1.2 },
			],
		},
		request: {
			seconds: 5.4,
			gestures: [
				{ do: 'touch', target: `${BROWSER}.entry.${feature}`, offset: [0, 0, 0.004], at: 0.9, for: 0.6 },
				{ do: 'glow', targets: [`${BROWSER}.entry.${feature}`], level: 1, at: 1.1, for: 0.3 },
				{ do: 'glow', targets: [`${BROWSER}.vacancy`], level: 0.8, at: 1.4, for: 0.5 },
				{ do: 'draw', target: 'request', at: 2.3, for: 1.5 },
				quiet('request.name', 3, 0.7),
			],
		},
		match: {
			seconds: 4.2,
			gestures: [
				{ do: 'glow', targets: [module], level: 1, at: 0.3, for: 0.6 },
				{ do: 'fade', targets: others, to: 0.42, at: 0.3, for: 0.8 },
				{ do: 'draw', target: 'match', at: 0.9, for: 1.7 },
				{ do: 'erase', targets: ['request', 'request.name'], at: 2.7, for: 0.8 },
			],
		},
		transfer: {
			seconds: 7,
			gestures: [
				{ do: 'erase', targets: ['match'], at: 0, for: 0.7 },
				{ do: 'fade', targets: [COPY], to: 1, at: 0.5, for: 0.6 },
				{ do: 'touch', target: COPY, offset: COPY_GRIP, at: 0.7, for: 0.3 },
				{ do: 'move', target: COPY, to: plan.halfway, carriedAt: COPY_GRIP, at: 1.1, for: 1.9 },
				{ do: 'turn', target: COPY, to: 0.06, at: 1.1, for: 1.9 },
				{ do: 'glow', targets: [module], level: 0.5, at: 1.6, for: 1 },
				quiet('original', 1.7, 0.6),
				{ do: 'draw', target: 'supply', at: 3.6, for: 1.3 },
				{ do: 'move', target: COPY, to: room, at: 5.2, for: 1.3 },
				{ do: 'turn', target: COPY, to: plan.browserTurn, at: 5.2, for: 1.3 },
				{ do: 'erase', targets: [`${COPY}.tag`], at: 5.9, for: 0.5 },
				{ do: 'erase', targets: ['supply'], at: 6.1, for: 0.7 },
			],
		},
		available: {
			seconds: 5.2,
			gestures: [
				{ do: 'fade', targets: [`${BROWSER}.vacancy`], to: 0, at: 0.1, for: 0.5 },
				{ do: 'erase', targets: [COPY], at: 0.4, for: 0.9 },
				...opened.flatMap((id, i): Gesture[] => [
					quiet(id, 0.6 + i * 0.16, 0.9),
					{ do: 'stretch', target: id, from: feature === 'charts' ? 0.02 : 1, to: 1, at: 0.6 + i * 0.16, for: 1.1 },
				]),
				{ do: 'glow', targets: opened, level: 1, at: 0.9, for: 0.7 },
				{
					do: 'touch',
					target: `${BROWSER}.body`,
					offset: [-BROWSER_SIZE[0] / 2, BROWSER_ROOM[1] + 0.06, 0.03],
					at: 1.7,
					for: 0.8,
				},
				{ do: 'glow', targets: opened, level: 0.4, at: 3, for: 1 },
				{ do: 'fade', targets: others, to: 0.7, at: 3.2, for: 1 },
			],
		},
		saving: {
			seconds: 7,
			gestures: [
				quiet('saving', 0.4, 1.2),
				quiet('remark', 1.6, 1.2),
				quiet('remark.marks', 1.4, 1),
				{ do: 'draw', target: 'remark.line', at: 2.8, for: 1.5 },
			],
		},
		clear: {
			seconds: 5.6,
			gestures: [
				{
					do: 'sweep',
					from: onto(plan.browser, plan.browserTurn, [-0.28, 0.12, 0.12]),
					to: onto(plan.rack, plan.rackTurn, [0, 0.2, 0.2]),
					at: 0.8,
					for: 1.4,
				},
				{ do: 'erase', targets: [BROWSER, 'remark', 'remark.line', 'remark.marks'], at: 0.9, for: 1.2 },
				{ do: 'erase', targets: [RACK, 'ring'], at: 1.6, for: 1.2 },
				{ do: 'erase', targets: ['floor', 'title', 'title.frame'], at: 2, for: 1.2 },
				{ do: 'store', at: 2.95, for: 2.4 },
			],
		},
	};
	return SUPPLY_BEATS.map((id) => ({ id, caption: words.captions[id], ...beats[id] }));
}

export function adaptiveFeatureSupplyTalk(
	words: SupplyTalkWords,
	feature: FeatureId,
	composition: Composition,
): HologramTalk {
	const plan = ARRANGEMENTS[composition];
	const shelf = (RACK_SIZE[1] - 0.125) / FEATURE_IDS.length;
	const copyStart = onto(plan.rack, plan.rackTurn, [
		0.03,
		RACK_SIZE[1] / 2 - 0.1 - shelf * (FEATURE_IDS.indexOf(feature) + 0.5),
		RACK_SIZE[2] / 2 + 0.07,
	]);
	const all = holograms(words, feature, plan).map((h) =>
		h.id === COPY
			? { ...h, at: copyStart, turn: plan.rackTurn }
			: h.id === BROWSER
				? { ...h, at: plan.nearby, turn: 0, scale: NEARBY_SCALE }
				: h,
	);
	const plans = beatPlans(words, feature, plan);
	return talkOf('adaptive-feature-supply', words.title, all, [
		{ ...plans[0], gestures: [{ do: 'fade', targets: [COPY], to: 0, at: 0, for: 0.001 }, ...plans[0].gestures] },
		...plans.slice(1),
	]);
}

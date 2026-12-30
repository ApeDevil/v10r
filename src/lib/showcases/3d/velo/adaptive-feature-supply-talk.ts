import { RACK_SIZE } from '#lib/holograms/hologram-parts.ts';
import { along } from '#lib/holograms/hologram-paths.ts';
import {
	type Act,
	type BeatPlan,
	type Gesture,
	type HologramPoint,
	type HologramTalk,
	type Shot,
	talkOf,
} from '#lib/holograms/hologram-talk.ts';
import { inTurn, STRIKE, storePointer, takePointer } from '#lib/holograms/velo-acts.ts';
import {
	BROWSER,
	COPY,
	FEATURE_IDS,
	type FeatureId,
	openedParts,
	ROOM,
	SERVER,
	STACK,
	type SupplyLabels,
	stackPlace,
	stackSlab,
	supplyHolograms,
} from './supply-holograms.ts';
import {
	type Composition,
	SUPPLY_ARRANGEMENTS,
	SUPPLY_TAKES,
	type SupplyArrangement,
	type SupplyTake,
} from './supply-stage.ts';

export { FEATURE_IDS, type FeatureId } from './supply-holograms.ts';
export type { Composition } from './supply-stage.ts';

export const SUPPLY_BEATS = [
	'overload',
	'question',
	'rethink',
	'server',
	'browser',
	'request',
	'copy',
	'flight',
	'run',
	'reopen',
	'clear',
] as const;
export type SupplyBeat = (typeof SUPPLY_BEATS)[number];

export interface SupplyTalkWords extends SupplyLabels {
	title: string;
	captions: Record<SupplyBeat, string>;
}

const LANDINGS = [0.6, 1.3, 2.0, 2.7, 3.4];
const FALLING = 0.42;
const PRESENTING = 2.8;

const quiet = (target: string, at: number, seconds: number): Gesture => ({
	do: 'draw',
	target,
	byHand: false,
	at,
	for: seconds,
});
const fade = (targets: readonly string[], to: number, at: number, seconds: number): Gesture => ({
	do: 'fade',
	targets,
	to,
	at,
	for: seconds,
});
const glow = (targets: readonly string[], level: number, at: number, seconds: number): Gesture => ({
	do: 'glow',
	targets,
	level,
	at,
	for: seconds,
});
const act = (clip: string, at: number, blend = 0): Act => ({ clip, at, blend });
const AT_ONCE = 0.001;

const onto = ({ at, turn, scale }: SupplyArrangement['server'], [x, y, z]: HologramPoint): HologramPoint => [
	at[0] + (x * Math.cos(turn) + z * Math.sin(turn)) * scale,
	at[1] + y * scale,
	at[2] + (z * Math.cos(turn) - x * Math.sin(turn)) * scale,
];

function overload(): Omit<BeatPlan, 'id' | 'caption'> {
	const fallen = FEATURE_IDS.toReversed();
	return {
		seconds: 7.4,
		still: 5.2,
		acts: inTurn(0, ['carry_build'], 'carry'),
		gestures: [
			{ do: 'ride', target: STACK, socket: 'carry_socket', offset: [0, 0, 0], to: 1, at: 0, for: AT_ONCE },
			{
				do: 'ride',
				target: 'surprise',
				socket: 'head',
				offset: [-0.1, 0.16, 0],
				upright: true,
				to: 1,
				at: 0,
				for: AT_ONCE,
			},
			...fallen.flatMap((id, i): Gesture[] => {
				const [x, y, z] = stackPlace(id);
				const at = LANDINGS[i] - FALLING * 0.72;
				return [
					{ do: 'move', target: stackSlab(id), to: [x, y + 1.3, z], at: 0, for: AT_ONCE },
					fade([stackSlab(id)], 0, 0, AT_ONCE),
					fade([stackSlab(id)], 1, at, 0.12),
					{ do: 'move', target: stackSlab(id), to: [x, y, z], pace: 'fall', at, for: FALLING },
					glow([stackSlab(id)], 1.2, LANDINGS[i], 0.06),
					glow([stackSlab(id)], 0.15, LANDINGS[i] + 0.08, 0.7),
				];
			}),
			{
				do: 'sway',
				targets: fallen.map(stackSlab),
				by: 0.012,
				at: LANDINGS[4] + 0.2,
				for: 7.4 - LANDINGS[4] - 0.2 + 0.3,
			},
			quiet('surprise', LANDINGS[4] - 0.05, 0.22),
			fade(['surprise'], 0, LANDINGS[4] + 1.5, 0.5),
		],
	};
}

function beatPlans(
	feature: FeatureId,
	plan: SupplyArrangement,
	shot: (take: SupplyTake, at?: number) => Shot,
): Record<SupplyBeat, Omit<BeatPlan, 'id' | 'caption'>> {
	const module = `${SERVER}.${feature}`;
	const others = FEATURE_IDS.filter((id) => id !== feature).map((id) => `${SERVER}.${id}`);
	const opened = openedParts(feature);
	const room = onto(plan.browser, ROOM);
	const shelf = (RACK_SIZE[1] - 0.125) / FEATURE_IDS.length;
	const shelved = onto(plan.server, [0, RACK_SIZE[1] / 2 - 0.1 - shelf * (FEATURE_IDS.indexOf(feature) + 0.5), 0.2]);
	const pointer = takePointer(0.3);
	const stored = storePointer(0.2);
	const settle = (target: string, { at, turn, scale }: SupplyArrangement['server'], from: number): Gesture[] => [
		{ do: 'move', target, to: at, arc: 0.12, at: from, for: 1.3 },
		{ do: 'turn', target, to: turn, at: from, for: 1.3 },
		{ do: 'resize', target, to: scale, at: from, for: 1.3 },
	];
	const openPicture = (at: number, pace: number): Gesture[] => [
		fade(['opened'], 1, at, AT_ONCE),
		fade(['opened.panel'], 1, at, 0.3 * pace),
		...opened.flatMap((id, i): Gesture[] => [
			fade([id], 1, at + i * 0.13 * pace, 0.1),
			feature === 'charts'
				? { do: 'stretch', target: id, from: 0.02, to: 1, pace: 'spring', at: at + i * 0.13 * pace, for: 1.1 * pace }
				: quiet(id, at + 0.1, 1.1 * pace),
			glow([id], 2, at + i * 0.13 * pace, 0.4 * pace),
			glow([id], 1.1, at + 1.4 * pace, 0.8),
		]),
	];
	return {
		overload: { ...overload(), shots: [shot('overload')] },
		question: {
			seconds: 4.4,
			still: 2.8,
			shots: [shot('question', 0.75)],
			acts: inTurn(0, ['carry_drop'], 'question'),
			gestures: [
				...FEATURE_IDS.flatMap((id, i): Gesture[] => [
					{
						do: 'move',
						target: stackSlab(id),
						to: [0, stackPlace(id)[1] + 0.35 + (FEATURE_IDS.length - i) * 0.05, 0.1],
						at: 0.25,
						for: 0.7,
					},
					{ do: 'erase', targets: [stackSlab(id)], at: 0.25 + i * 0.05, for: 0.6 },
				]),
			],
		},
		rethink: {
			seconds: 4,
			still: 2.2,
			shots: [shot('rethink')],
			acts: inTurn(0, ['rethink'], 'idle'),
			gestures: [
				fade(['thought.all', 'thought.one'], 0, 0, AT_ONCE),
				fade(['thought.all'], 1, 0.85, 0.3),
				fade(['thought.one'], 1, 1.4, 0.3),
				glow(['thought.one.body'], 1, 1.4, 0.4),
			],
		},
		server: {
			seconds: 11.6,
			still: 9.4,
			shots: [shot('notice'), shot('trace', 3.3), shot('places', 10.3)],
			acts: [act('idle', 0), ...pointer.acts, ...inTurn(3.1, ['draw_lunge'], 'lunge_hold'), act('pointer_hold', 10.3)],
			gestures: [
				...pointer.gestures,
				{ do: 'draw', target: `${SERVER}.base`, at: 4.2, for: 2.2 },
				quiet(`${SERVER}.marks`, 5, 1.5),
				fade([`${SERVER}.body`], 1, 6.7, 0.2),
				{
					do: 'stretch',
					target: `${SERVER}.body`,
					from: 0.01,
					to: 1,
					pulledAt: [-RACK_SIZE[0] / 2, RACK_SIZE[2] / 2],
					at: 6.8,
					for: 1.5,
				},
				quiet(`${SERVER}.construction`, 7.6, 1),
				quiet(`${SERVER}.name`, 8.2, 0.5),
				...FEATURE_IDS.flatMap((id, i): Gesture[] => [
					quiet(`${SERVER}.${id}`, 8 + i * 0.12, 0.8),
					quiet(`${SERVER}.${id}.icon`, 8.3 + i * 0.12, 0.4),
					quiet(`${SERVER}.${id}.name`, 8.4 + i * 0.12, 0.4),
				]),
				...settle(SERVER, plan.server, 9.75),
				fade([`${SERVER}.marks`, `${SERVER}.construction`], 0.25, 9.8, 1),
			],
		},
		browser: {
			seconds: 6.2,
			still: 5.4,
			acts: [],
			gestures: [
				{ do: 'draw', target: `${BROWSER}.body`, at: 0.2, for: 2.2 },
				...settle(BROWSER, plan.browser, 2.2),
				quiet(`${BROWSER}.construction`, 3, 1),
				quiet(`${BROWSER}.bar`, 2.4, 0.7),
				quiet(`${BROWSER}.lights`, 2.8, 0.4),
				quiet(`${BROWSER}.name`, 3, 0.6),
				...FEATURE_IDS.map((id, i) => quiet(`${BROWSER}.entry.${id}`, 3.3 + i * 0.12, 0.4)),
				quiet(`${BROWSER}.vacancy`, 3.8, 1),
				quiet(`${BROWSER}.tile`, 4.2, 0.8),
				quiet(`${BROWSER}.tile.icon`, 4.6, 0.4),
				quiet(`${BROWSER}.tile.name`, 4.6, 0.4),
				fade([`${BROWSER}.construction`], 0.25, 4.6, 1),
			],
		},
		request: {
			seconds: 5.8,
			still: 5,
			shots: [shot('request')],
			acts: [],
			gestures: [
				{ do: 'look', to: onto(plan.browser, ROOM), at: 0, for: AT_ONCE },
				{ do: 'touch', target: `${BROWSER}.tile`, offset: [-0.088, -0.018, 0.02], at: 1.1, for: 3.2 },
				quiet('ripple', 1.2, 0.05),
				{ do: 'resize', target: 'ripple', to: 1.3, at: 1.2, for: 1.2 },
				fade(['ripple'], 0, 1.7, 0.7),
				glow([`${BROWSER}.tile`, `${BROWSER}.tile.icon`], 1.4, 1.2, 0.2),
				glow([`${BROWSER}.vacancy`], 0.8, 1.4, 0.4),
				quiet('request', 1.9, 1.5),
				quiet('request.name', 2.6, 0.6),
				{ do: 'look', to: plan.server.at, at: 2.4, for: 0.8 },
				glow([module], 1.6, 3.4, 0.4),
				fade(others, 0.5, 3.4, 0.6),
			],
		},
		copy: {
			seconds: 7.6,
			still: 6.4,
			shots: [shot('copy')],
			acts: [...inTurn(0.2, ['inspect_in'], 'inspect'), ...inTurn(6.6, ['inspect_out'])],
			gestures: [
				{ do: 'erase', targets: ['request', 'request.name'], at: 0, for: AT_ONCE },
				fade([`${COPY}.streaks`, `${COPY}.tag`], 0, 0, AT_ONCE),
				{ do: 'move', target: COPY, to: shelved, at: 0, for: AT_ONCE },
				{ do: 'turn', target: COPY, to: plan.server.turn, at: 0, for: AT_ONCE },
				fade([COPY], 1, 0.4, 0.5),
				{
					do: 'ride',
					target: COPY,
					socket: 'palm_socket_R',
					offset: [0, 0.17, 0.03],
					upright: true,
					to: 1,
					at: 0.9,
					for: 1.5,
				},
				{ do: 'turn', target: COPY, to: 0.35, at: 0.9, for: 1.5 },
				quiet(`${SERVER}.original`, 1.6, 0.5),
				fade([`${COPY}.tag`], 1, 2.4, 0.5),
				{ do: 'look', to: 'viewer', at: 0, for: AT_ONCE },
				{ do: 'draw', target: 'annotation', at: 4, for: 1.6 },
			],
		},
		flight: {
			seconds: 3.25,
			still: 2.1,
			shots: [shot('flick'), shot('flight', STRIKE + 0.26)],
			acts: inTurn(0, ['flick', 'flick_back'], 'pointer_hold'),
			gestures: [
				{ do: 'erase', targets: ['annotation', `${COPY}.tag`], at: 0, for: 0.4 },
				{
					do: 'ride',
					target: COPY,
					socket: 'palm_socket_R',
					offset: [0, 0.17, 0.03],
					upright: true,
					to: 0,
					at: 0.12,
					for: 0.42,
				},
				{ do: 'move', target: COPY, to: plan.struck.at, at: 0, for: AT_ONCE },
				glow([`${COPY}.body`], 1.5, 0.84, 0.05),
				{ do: 'move', target: COPY, to: plan.struck.away, pace: 'steady', at: 0.56, for: 0.24 },
				{ do: 'move', target: COPY, to: plan.flight.from, at: 0.81, for: AT_ONCE },
				{ do: 'turn', target: COPY, to: plan.flight.turn, at: 0.81, for: AT_ONCE },
				{ do: 'move', target: COPY, to: plan.flight.near, at: 0.82, for: 0.75 },
				{
					do: 'move',
					target: COPY,
					to: along(plan.flight.near, plan.flight.past, 0.07),
					pace: 'steady',
					at: 1.57,
					for: 1.13,
				},
				glow([`${COPY}.body`], 0.8, 1.12, 0.3),
				{ do: 'tilt', target: COPY, to: 0.12, at: 0.8, for: 1.9 },
				fade([`${COPY}.streaks`], 1, 1.1, 0.2),
				{ do: 'resize', target: COPY, to: 1.5, at: 0.8, for: 1.9 },
				{ do: 'move', target: COPY, to: plan.flight.past, pace: 'whip', at: 2.7, for: 0.55 },
			],
		},
		run: {
			seconds: 4.4,
			still: 3.6,
			shots: [shot('run')],
			acts: [act('pointer_hold', 0)],
			gestures: [
				{ do: 'move', target: COPY, to: onto(plan.browser, [ROOM[0] - 0.3, ROOM[1] + 0.02, 0.7]), at: 0, for: AT_ONCE },
				{ do: 'turn', target: COPY, to: plan.browser.turn, at: 0, for: AT_ONCE },
				{ do: 'tilt', target: COPY, to: 0, at: 0, for: AT_ONCE },
				{ do: 'resize', target: COPY, to: plan.browser.scale * 0.8, at: 0, for: AT_ONCE },
				{ do: 'move', target: COPY, to: room, at: 0.05, for: 0.9 },
				fade([`${COPY}.streaks`], 0, 0.5, 0.4),
				fade([`${SERVER}.original`], 0, 0, 0.4),
				fade([`${BROWSER}.tile`], 0, 0.1, 0.35),
				fade([`${BROWSER}.vacancy`], 0, 0.6, 0.4),
				{ do: 'erase', targets: [COPY], at: 0.95, for: 0.7 },
				...openPicture(1.1, 1),
			],
		},
		reopen: {
			seconds: 8.8,
			still: 7.4,
			shots: [shot('reopen')],
			acts: [...stored.acts, ...inTurn(PRESENTING, ['present_in'], 'present')],
			gestures: [
				...stored.gestures,
				fade(['opened'], 0, 2.6, 0.5),
				fade([`${BROWSER}.tile`], 1, 2.8, 0.5),
				{ do: 'look', to: onto(plan.browser, ROOM), at: 3, for: 0.6 },
				glow([`${BROWSER}.tile`, `${BROWSER}.tile.icon`], 1.6, 4.4, 0.2),
				fade([`${BROWSER}.tile`], 0, 4.7, 0.15),
				fade(['opened'], 1, 4.7, 0.15),
				fade(['reopen'], 1, 4.7, 0.15),
				glow(['reopen', 'reopen.icon'], 1.6, 4.8, 0.2),
				{ do: 'tilt', target: 'reopen', to: -Math.PI * 2, at: 4.7, for: 0.9 },
				quiet('loaded', 5.2, 0.8),
				quiet('loaded.lines', 5.6, 0.7),
				{ do: 'look', to: 'viewer', at: 6.4, for: 0.7 },
			],
		},
		clear: {
			seconds: 7.4,
			still: 5,
			shots: [shot('clear')],
			acts: inTurn(0, ['present_out', 'resolve_in'], 'resolve'),
			gestures: [
				{ do: 'erase', targets: ['loaded', 'loaded.lines'], at: 0.2, for: 1 },
				{ do: 'erase', targets: [SERVER], at: 1.2, for: 1.8 },
				{ do: 'erase', targets: [BROWSER], at: 1.5, for: 1.8 },
				quiet('title', 3, 1),
				quiet('title.lines', 3.4, 0.9),
			],
		},
	};
}

const PROLOGUE: Gesture[] = [fade([`${SERVER}.body`, COPY, 'opened', 'opened.panel', 'reopen'], 0, 0, AT_ONCE)];

export function adaptiveFeatureSupplyTalk(
	words: SupplyTalkWords,
	feature: FeatureId,
	composition: Composition,
): HologramTalk {
	const plan = SUPPLY_ARRANGEMENTS[composition];
	const takes = SUPPLY_TAKES[composition];
	const plans = beatPlans(feature, plan, (take, at = 0) => ({ ...takes[take], at }));
	const beats = SUPPLY_BEATS.map((id): BeatPlan => ({ id, caption: words.captions[id], ...plans[id] }));
	const [first, ...others] = beats;
	return talkOf('adaptive-feature-supply', words.title, supplyHolograms(words, words.title, feature, plan), [
		{
			...first,
			gestures: [...PROLOGUE, ...fadeOutOpened(feature), ...first.gestures],
		},
		...others,
	]);
}

const fadeOutOpened = (feature: FeatureId): Gesture[] => [fade(openedParts(feature), 0, 0, AT_ONCE)];

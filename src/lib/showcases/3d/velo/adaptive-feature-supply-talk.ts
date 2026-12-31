import {
	type Act,
	type BeatPlan,
	type Gesture,
	type HologramPoint,
	type HologramTalk,
	type Shot,
	type SoundName,
	talkOf,
} from '#lib/holograms/hologram-talk.ts';
import { inTurn, MOVEMENTS, storePointer, takePointer } from '#lib/holograms/velo-acts.ts';
import { FEATURE_IDS, type FeatureId, featureCardOf, featureNameOf, moduleOf } from './supply-features.ts';
import {
	BROWSER,
	COPY,
	DOCK,
	MODULE_SIZE,
	onto,
	openedParts,
	RACK_SIZE,
	rowOf,
	SERVER,
	type SupplyLabels,
	slotOf,
	stackHeight,
	supplyHolograms,
} from './supply-holograms.ts';
import {
	type Composition,
	type Standing,
	SUPPLY_ARRANGEMENTS,
	SUPPLY_TAKES,
	type SupplyArrangement,
	type SupplyTake,
} from './supply-stage.ts';

export { FEATURE_IDS, type FeatureId } from './supply-features.ts';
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
	'compare',
	'payoff',
] as const;
export type SupplyBeat = (typeof SUPPLY_BEATS)[number];

export interface SupplyTalkWords extends SupplyLabels {
	title: string;
	captions: Record<SupplyBeat, string>;
}

type Plan = Omit<BeatPlan, 'id' | 'caption'>;

const AT_ONCE = 0.001;
const NOTES: Record<FeatureId, number> = { search: 0, notes: 1, sheet: 2, maps: 3, charts: 4 };
const FALLING = 0.36;
const IN_ARMS = 0.07;
const ON_PALM: HologramPoint = [0, MODULE_SIZE[1] / 2 + 0.025, 0.02];
const ON_FINGERTIP: HologramPoint = [0, MODULE_SIZE[1] / 2, 0];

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
const flash = (targets: readonly string[], level: number, at: number, rest = 0.12): Gesture[] => [
	glow(targets, level, at, 0.07),
	glow(targets, rest, at + 0.1, 0.8),
];
const move = (target: string, to: HologramPoint, at: number, seconds: number, how: Partial<Gesture> = {}): Gesture =>
	({ do: 'move', target, to, at, for: seconds, ...how }) as Gesture;
const turn = (target: string, to: number, at: number, seconds: number): Gesture => ({
	do: 'turn',
	target,
	to,
	at,
	for: seconds,
});
const resize = (target: string, to: number, at: number, seconds: number): Gesture => ({
	do: 'resize',
	target,
	to,
	at,
	for: seconds,
});
const ride = (
	target: string,
	socket: string,
	offset: HologramPoint,
	to: 0 | 1,
	at: number,
	seconds: number,
	how: { upright?: boolean; pace?: Gesture['pace'] } = {},
): Gesture => ({ do: 'ride', target, socket, offset, to, at, for: seconds, ...how });
const sound = (
	name: SoundName,
	at: number,
	seconds: number,
	how: { note?: number; level?: number; by?: string } = {},
) => ({ do: 'sound', sound: name, at, for: seconds, ...how }) satisfies Gesture;
const act = (clip: string, at: number, blend = 0): Act => ({ clip, at, blend });

const bodyOf = (id: FeatureId) => `${moduleOf(id)}.body`;
const FALLEN = FEATURE_IDS.toReversed();

function overload(): Plan {
	const { carry_build: build, carry_totter: totter } = MOVEMENTS;
	const landings = [build.land_1, build.land_2, build.land_3, build.land_4, build.land_5];
	return {
		seconds: 6.4,
		still: 5.2,
		speaks: 1.5,
		acts: inTurn(0, ['carry_build', 'carry_totter'], 'carry'),
		gestures: FALLEN.flatMap((id, i): Gesture[] => {
			const target = moduleOf(id);
			const [height, at] = [stackHeight(id), landings[i] - FALLING * 0.72];
			return [
				ride(target, 'carry_socket', [0, height + 1.2, IN_ARMS], 1, 0, AT_ONCE),
				turn(target, Math.PI / 2, 0, AT_ONCE),
				fade([target], 1, at, 0.1),
				ride(target, 'carry_socket', [0, height, IN_ARMS], 1, at, FALLING, { pace: 'fall' }),
				...flash([bodyOf(id)], 1.3, landings[i]),
				sound('thud', landings[i], 0.4, { note: NOTES[id], by: target, level: 0.8 + i * 0.05 }),
			];
		}).concat(
			{
				do: 'sway',
				targets: FALLEN.map(moduleOf),
				by: 0.012,
				at: build.seconds + totter.tip - 0.3,
				for: 3,
			},
			quiet('tally.all', landings[4] + 0.15, 0.4),
			sound('creak', build.seconds + totter.tip - 0.25, totter.catch - totter.tip + 0.3, { note: 2 }),
		),
	};
}

function question(near: Standing): Plan {
	const { release } = MOVEMENTS.carry_drop;
	const hung = MOVEMENTS.carry_drop.seconds + 0.3;
	return {
		seconds: 4.6,
		still: 3.6,
		speaks: 1.5,
		acts: inTurn(0, ['carry_drop', 'skeptic'], 'idle'),
		gestures: FEATURE_IDS.flatMap((id, i): Gesture[] => {
			const target = moduleOf(id);
			const [x, y, z] = slotOf(id);
			const leaves = release + NOTES[id] * 0.05;
			const loose = Math.sin(i * 2.4 + 1);
			return [
				move(target, onto(near, [x + loose * 0.09, y + 0.03, z + 0.12 + Math.cos(i * 2.4) * 0.05]), 0, AT_ONCE),
				turn(target, near.turn + loose * 0.16, leaves, 1.1),
				resize(target, near.scale, leaves, 1.1),
				ride(target, 'carry_socket', [0, stackHeight(id), IN_ARMS], 0, leaves, 0.5),
				glow([bodyOf(id)], 0, hung, 0.5),
				sound('glass', leaves + 1, 0.6, { note: NOTES[id], by: target, level: 0.4 }),
			];
		}).concat([
			fade(['tally.all'], 0, 0, 0.15),
			sound('whoosh', release, 0.9, { level: 0.5 }),
			{ do: 'look', to: near.at, at: 0.9, for: 0.6 },
			{ do: 'look', to: 'viewer', at: 3.1, for: 0.5 },
		]),
	};
}

const rethink: Plan = {
	seconds: 3.6,
	still: 2.8,
	speaks: 1,
	acts: inTurn(0, ['discover'], 'idle'),
	gestures: [
		fade(['thought.one'], 0, 0, AT_ONCE),
		fade(['thought.all'], 0.35, 1, 0.5),
		fade(['thought.one'], 1, 1, 0.35),
		glow(['thought.one.body'], 0.8, 1, 0.5),
		sound('glass', 1, 1.2, { note: 4 }),
		sound('swell', 1, 1.8, { note: 1, level: 0.6 }),
	],
};

function server({ serverNear: near, server: settled }: SupplyArrangement): Plan {
	const pointer = takePointer(0);
	const drawing = MOVEMENTS.pointer_retrieve.seconds + 0.1;
	const seconds = 8.2;
	const moves = near !== settled;
	return {
		seconds,
		still: 7.9,
		speaks: 4.3,
		acts: [
			...pointer.acts.slice(0, 1),
			...inTurn(drawing, ['draw_lunge'], 'lunge_hold'),
			...inTurn(seconds - 1.25, ['lunge_out']),
		],
		gestures: [
			...pointer.gestures,
			fade(FEATURE_IDS.map(moduleOf), 0, 0, AT_ONCE),
			fade(FEATURE_IDS.map(moduleOf), 1, drawing, AT_ONCE),
			{ do: 'draw', target: `${SERVER}.anchor`, at: drawing + 0.9, for: 0.7 },
			{ do: 'draw', target: `${SERVER}.base`, at: drawing + 1.6, for: 1.4 },
			quiet(`${SERVER}.marks`, drawing + 2, 1.2),
			fade([`${SERVER}.body`], 1, drawing + 3.25, 0.1),
			{
				do: 'stretch',
				target: `${SERVER}.body`,
				from: 0.01,
				to: 1,
				pulledAt: [RACK_SIZE[0] / 2, RACK_SIZE[2] / 2],
				at: drawing + 3.4,
				for: 1,
			},
			quiet(`${SERVER}.guides`, drawing + 4, 0.6),
			{ do: 'surface', targets: [`${SERVER}.body`], at: drawing + 4.35, for: 0.9 },
			quiet(`${SERVER}.name`, drawing + 4.7, 0.4),
			...FEATURE_IDS.flatMap((id, i): Gesture[] => {
				const at = drawing + 4.25 + i * 0.15;
				return [
					move(moduleOf(id), onto(near, slotOf(id)), at, 0.45),
					turn(moduleOf(id), near.turn, at, 0.45),
					...flash([bodyOf(id)], 1, at + 0.42),
					sound('glass', at + 0.42, 0.5, { note: NOTES[id], by: moduleOf(id), level: 0.6 }),
				];
			}),
			quiet(`${SERVER}.lamps`, drawing + 4.7, 0.8),
			fade([`${SERVER}.anchor`, `${SERVER}.marks`, `${SERVER}.base`, `${SERVER}.guides`], 0, drawing + 5.5, 0.7),
			...(moves
				? [SERVER, ...FEATURE_IDS.map(moduleOf)].flatMap((target): Gesture[] => {
						const id = FEATURE_IDS.find((feature) => moduleOf(feature) === target);
						const to = id ? onto(settled, slotOf(id)) : settled.at;
						return [move(target, to, seconds - 0.9, 0.9), turn(target, settled.turn, seconds - 0.9, 0.9)];
					})
				: []),
		],
	};
}

function browser({ server: rack, browser: standing }: SupplyArrangement): Plan {
	const stored = storePointer(3.9);
	return {
		seconds: 5.9,
		still: 4,
		speaks: 1.7,
		acts: [...inTurn(0, ['conduct'], 'pointer_hold'), ...stored.acts],
		gestures: [
			...stored.gestures,
			{ do: 'look', to: standing.at, at: 0.2, for: 0.6 },
			sound('swell', 0.4, 2.2, { note: 2, by: BROWSER, level: 0.8 }),
			quiet(`${BROWSER}.frame`, 0.4, 0.9),
			quiet(`${BROWSER}.body`, 0.6, 1),
			{ do: 'surface', targets: [`${BROWSER}.body`], at: 1.2, for: 0.9 },
			quiet(`${BROWSER}.bar`, 1.5, 0.5),
			quiet(`${BROWSER}.lights`, 1.7, 0.3),
			quiet(`${BROWSER}.name`, 1.7, 0.5),
			quiet(`${BROWSER}.vacancy`, 2, 0.9),
			...FEATURE_IDS.flatMap((id, i): Gesture[] => {
				const [name, at] = [featureNameOf(id), 1.9 + i * 0.18];
				const [x, y, z] = slotOf(id);
				return [
					move(name, onto(rack, [x, y, z + MODULE_SIZE[2] / 2]), 0, AT_ONCE),
					turn(name, rack.turn, 0, AT_ONCE),
					resize(name, rack.scale, 0, AT_ONCE),
					...flash([bodyOf(id)], 0.8, at),
					fade([name], 1, at, 0.15),
					move(name, onto(standing, rowOf(id)), at, 1.05, { arc: -0.12 }),
					turn(name, standing.turn, at, 1.05),
					resize(name, standing.scale, at, 1.05),
					glow([`${name}.icon`, `${name}.name`, featureCardOf(id)], 0.9, at, 0.2),
					glow([`${name}.icon`, `${name}.name`, featureCardOf(id)], 0, at + 1, 0.4),
					sound('glass', at + 0.95, 0.35, { note: NOTES[id], by: name, level: 0.35 }),
				];
			}),
			fade([`${BROWSER}.frame`], 0, 3.6, 0.8),
			{ do: 'look', to: 'viewer', at: 4.3, for: 0.7 },
		],
	};
}

const PRESSING = 0.4;

function request(feature: FeatureId, { server: rack, browser: standing }: SupplyArrangement): Plan {
	const row = featureCardOf(feature);
	const name = featureNameOf(feature);
	const contact = PRESSING + MOVEMENTS.press.contact;
	return {
		seconds: 4.8,
		still: 3.6,
		speaks: 0.6,
		acts: [act('idle', 0), ...inTurn(PRESSING, ['press'], 'idle')],
		gestures: [
			{ do: 'look', to: onto(standing, rowOf(feature)), at: 0, for: AT_ONCE },
			{ do: 'press', target: row, offset: [-0.1, 0, 0.012], at: contact - 0.05, for: 0.35 },
			fade([row], 1, contact, 0.05),
			glow([row, `${name}.icon`, `${name}.name`], 1.5, contact, 0.1),
			glow([row, `${name}.icon`, `${name}.name`], 0.7, contact + 0.3, 0.8),
			quiet('ripple', contact, 0.05),
			resize('ripple', 1.3, contact, 0.8),
			fade(['ripple'], 0, contact + 0.3, 0.5),
			quiet('request', contact + 0.7, 0.9),
			{ do: 'pulse', targets: ['request'], at: contact + 1.6, for: 0.8 },
			{ do: 'pulse', targets: ['request'], at: contact + 2.3, for: 0.8 },
			quiet('request.name', contact + 1.1, 0.5),
			{ do: 'look', to: rack.at, at: contact + 0.7, for: 0.8 },
			...flash([bodyOf(feature)], 1.4, contact + 1.9, 0.6),
		],
	};
}

function copy(feature: FeatureId, { server: rack }: SupplyArrangement): Plan {
	const calling = 0.5;
	const caught = calling + MOVEMENTS.call_in.catch;
	const [x, y, z] = slotOf(feature);
	const others = FEATURE_IDS.filter((id) => id !== feature).map(moduleOf);
	return {
		seconds: 4.8,
		still: 3.6,
		speaks: 0.9,
		acts: [act('idle', 0), ...inTurn(calling, ['call_in'], 'inspect')],
		gestures: [
			fade(['request', 'request.name'], 0, 0, AT_ONCE),
			{ do: 'look', to: rack.at, at: 0, for: AT_ONCE },
			fade(others, 0.45, 0.1, 0.6),
			glow([bodyOf(feature)], 1.5, 0.1, 0.4),
			move(COPY, onto(rack, [x, y, z]), 0, AT_ONCE),
			turn(COPY, rack.turn, 0, AT_ONCE),
			resize(COPY, rack.scale, 0, AT_ONCE),
			fade([COPY], 1, 0.45, 0.25),
			move(COPY, onto(rack, [x + 0.05, y, z + 0.42]), 0.45, 0.6),
			resize(COPY, 1, 0.6, 0.8),
			ride(COPY, 'palm_socket_R', ON_PALM, 1, caught - 0.75, 0.75, { upright: true }),
			turn(COPY, 0.12, caught - 0.75, 0.75),
			...flash([`${COPY}.body`], 1.4, caught, 0.4),
			sound('swell', 0.45, 1.6, { note: NOTES[feature], by: COPY, level: 0.7 }),
			sound('glass', caught, 0.9, { note: NOTES[feature], by: COPY }),
			glow([bodyOf(feature)], 0.5, 1.4, 0.6),
			quiet('original', 1.3, 0.5),
			fade([`${COPY}.tag`], 1, caught + 0.3, 0.4),
			{ do: 'look', to: onto(rack, [0.6, 0.5, 0.6]), at: caught, for: 0.4 },
			{ do: 'look', to: 'viewer', at: caught + 1.4, for: 0.6 },
		],
	};
}

function flight(feature: FeatureId, plan: SupplyArrangement): Plan {
	const { release } = MOVEMENTS.throw;
	const cut = release + 0.16;
	const [x, y, z] = plan.flight.near;
	return {
		seconds: 3,
		still: 2,
		speaks: 1.2,
		acts: inTurn(0, ['throw'], 'idle'),
		gestures: [
			fade([`${COPY}.tag`, 'original'], 0, 0, 0.3),
			{ do: 'look', to: plan.browser.at, at: 0.1, for: 0.5 },
			move(COPY, [x - 0.1, y + 0.35, z - 0.55], 0, AT_ONCE),
			ride(COPY, 'palm_socket_R', ON_PALM, 0, release, 0.12, { upright: true }),
			move(COPY, [x + 1.1, y + 0.4, z - 0.4], release, 0.3, { pace: 'steady' }),
			move(COPY, [x - 1.1, y, z - 0.1], cut, AT_ONCE),
			turn(COPY, plan.flight.turn, cut, AT_ONCE),
			fade([`${COPY}.streaks`], 1, cut, AT_ONCE),
			glow([`${COPY}.body`], 0.9, cut, AT_ONCE),
			move(COPY, [x - 0.12, y, z], cut + 0.01, 0.5),
			move(COPY, [x + 0.3, y, z], cut + 0.45, 0.9, { pace: 'steady' }),
			{ do: 'tilt', target: COPY, to: 0.1, at: cut, for: 1.6 },
			sound('cloth', MOVEMENTS.throw.load, 0.25),
			sound('whoosh', release - 0.05, 0.7, { by: COPY }),
			sound('swell', cut, 1.4, { note: NOTES[feature], level: 0.5 }),
			sound('whoosh', cut + 1.1, 0.7, { by: COPY, level: 0.7 }),
			move(COPY, [x + 1.5, y, z + 0.1], cut + 1.3, 0.5, { pace: 'whip' }),
		],
	};
}

const PICTURE_STEP = 0.11;

function openPicture(parts: readonly string[], feature: FeatureId, at: number): Gesture[] {
	return [
		fade(['opened', 'opened.panel'], 1, at, AT_ONCE),
		{ do: 'stretch', target: 'opened.panel', from: 0.2, to: 1, pace: 'spring', at, for: 0.9 },
		glow(['opened.panel'], 1.2, at, 0.05),
		glow(['opened.panel'], 0.1, at + 0.1, 0.9),
		...parts.flatMap((id, i): Gesture[] => {
			const from = at + 0.25 + i * PICTURE_STEP;
			return [
				fade([id], 1, from, 0.05),
				feature === 'charts'
					? { do: 'stretch', target: id, from: 0.02, to: 1, pace: 'spring', at: from, for: 1 }
					: quiet(id, from, 1),
				glow([id], 1.6, from, 0.3),
				sound('glass', from, 0.5, { note: i % 5, by: id, level: 0.35 }),
				glow([id], 0.5, from + 0.5, 0.8),
			];
		}),
	];
}

function run(feature: FeatureId, { browser: standing }: SupplyArrangement): Plan {
	const docked = 0.5;
	const [x, y, z] = DOCK;
	return {
		seconds: 3.4,
		still: 2.8,
		speaks: 0.9,
		acts: [act('idle', 0)],
		gestures: [
			move(COPY, onto(standing, [x - 0.9, y + 0.06, z + 0.5]), 0, AT_ONCE),
			turn(COPY, standing.turn, 0, AT_ONCE),
			{ do: 'tilt', target: COPY, to: 0, at: 0, for: AT_ONCE },
			resize(COPY, standing.scale, 0, AT_ONCE),
			move(COPY, onto(standing, DOCK), 0.02, docked - 0.02, { pace: 'whip' }),
			fade([`${COPY}.streaks`], 0, docked - 0.1, 0.12),
			...flash([`${COPY}.body`], 2, docked),
			sound('dock', docked, 1.2, { note: NOTES[feature], by: BROWSER }),
			quiet('landing', docked, 0.05),
			resize('landing', 1.15, docked, 0.7),
			fade(['landing'], 0, docked + 0.2, 0.5),
			...flash([`${BROWSER}.body`], 0.8, docked, 0),
			fade([`${BROWSER}.vacancy`], 0, docked + 0.1, 0.3),
			fade([COPY], 0, docked + 0.5, 0.18),
			...openPicture(openedParts(feature), feature, docked + 0.5),
		],
	};
}

function reopen(feature: FeatureId, { browser: standing }: SupplyArrangement): Plan {
	const pressing = 1.3;
	const contact = pressing + MOVEMENTS.press.contact;
	const row = featureCardOf(feature);
	return {
		seconds: 5.5,
		still: 4.6,
		speaks: 0.9,
		acts: [act('idle', 0), ...inTurn(pressing, ['press', 'satisfied'], 'idle')],
		gestures: [
			{ do: 'look', to: standing.at, at: 0, for: AT_ONCE },
			fade(['opened'], 0, 0.5, 0.3),
			sound('cloth', 0.5, 0.25, { by: BROWSER, level: 0.8 }),
			sound('dock', contact + 0.04, 1, { note: NOTES[feature], by: BROWSER, level: 0.5 }),
			glow([row, `${featureNameOf(feature)}.icon`, `${featureNameOf(feature)}.name`], 0, 0.5, 0.3),
			fade([`${BROWSER}.vacancy`], 1, 0.6, 0.3),
			{ do: 'press', target: row, offset: [-0.1, 0, 0.012], at: contact - 0.05, for: 0.3 },
			glow([row, `${featureNameOf(feature)}.icon`, `${featureNameOf(feature)}.name`], 1.6, contact, 0.05),
			fade([`${BROWSER}.vacancy`], 0, contact, 0.05),
			glow([row, `${featureNameOf(feature)}.icon`, `${featureNameOf(feature)}.name`], 0.7, contact + 0.15, 0.6),
			fade(['opened'], 1, contact, 0.06),
			glow(['opened.panel', ...openedParts(feature)], 1.8, contact, 0.05),
			glow(['opened.panel', ...openedParts(feature)], 0.4, contact + 0.1, 0.8),
			quiet('loaded', contact + 0.5, 0.6),
			{ do: 'look', to: 'viewer', at: contact + 0.9, for: 0.6 },
		],
	};
}

const LEFT_BEHIND = [
	SERVER,
	BROWSER,
	'opened',
	'loaded',
	...FEATURE_IDS.flatMap((id) => [moduleOf(id), featureNameOf(id)]),
];

function compare(feature: FeatureId): Plan {
	const { balance_in: balancing } = MOVEMENTS;
	const [toss, land] = [balancing.toss + 0.5, balancing.land + 0.5];
	return {
		seconds: 9,
		still: 6,
		speaks: 0.7,
		acts: [act('idle', 0), ...inTurn(0.5, ['balance_in'], 'balance')],
		gestures: [
			fade(LEFT_BEHIND, 0, 0, AT_ONCE),
			fade([`${COPY}.streaks`], 0, 0, AT_ONCE),
			resize(COPY, 1, 0, AT_ONCE),
			turn(COPY, 0.1, 0, AT_ONCE),
			ride(COPY, 'palm_socket_R', ON_PALM, 1, 0, AT_ONCE, { upright: true }),
			fade([COPY], 1, toss - 0.4, 0.25),
			glow([`${COPY}.body`], 1.4, toss - 0.4, 0.25),
			ride(COPY, 'palm_socket_R', [0, 0.42, 0], 1, toss, (land - toss) * 0.55, { upright: true }),
			ride(COPY, 'fingertip_socket_R', [0, 0.36, 0], 1, toss + (land - toss) * 0.55, AT_ONCE, { upright: true }),
			ride(COPY, 'fingertip_socket_R', ON_FINGERTIP, 1, toss + (land - toss) * 0.56, (land - toss) * 0.44, {
				upright: true,
				pace: 'fall',
			}),
			...flash([`${COPY}.body`], 1.4, land, 0.5),
			sound('whoosh', toss, 0.45, { by: COPY, level: 0.35 }),
			sound('glass', land, 1.8, { note: NOTES[feature], by: COPY }),
			sound('creak', 4.2, 1.4, { note: 2, level: 0.4 }),
			quiet('tally.one', land + 0.5, 0.5),
			{ do: 'look', to: onto({ at: [-1.6, 1.1, 1.2], turn: 0, scale: 1 }, [0, 0, 0]), at: 3, for: 0.6 },
			{ do: 'look', to: 'viewer', at: 5, for: 0.7 },
		],
	};
}

const payoff = (feature: FeatureId): Plan => ({
	seconds: 4.6,
	still: 3.6,
	speaks: 1.3,
	acts: inTurn(0.6, ['balance_nudge'], 'balance'),
	gestures: [
		fade(['tally.one'], 0, 0, 0.5),
		sound('tap', 0.6 + MOVEMENTS.balance_nudge.touch, 0.2, { level: 0.35 }),
		sound('swell', 0.9, 3, { note: NOTES[feature], level: 0.8 }),
		quiet('motto', 1.2, 0.8),
		quiet('title', 1.8, 0.7),
	],
});

const prologue = (feature: FeatureId): Gesture[] => [
	fade(FEATURE_IDS.map(featureCardOf), 0.6, 0, AT_ONCE),
	fade(
		[
			`${SERVER}.body`,
			...FEATURE_IDS.flatMap((id) => [moduleOf(id), featureNameOf(id)]),
			COPY,
			`${COPY}.streaks`,
			`${COPY}.tag`,
			'opened',
			'opened.panel',
			...openedParts(feature),
		],
		0,
		0,
		AT_ONCE,
	),
];

export function adaptiveFeatureSupplyTalk(
	words: SupplyTalkWords,
	feature: FeatureId,
	composition: Composition,
): HologramTalk {
	const plan = SUPPLY_ARRANGEMENTS[composition];
	const takes = SUPPLY_TAKES[composition];
	const take = (id: SupplyTake, at = 0): Shot => ({ ...takes[id], at });
	const plans: Record<SupplyBeat, Plan> = {
		overload: { ...overload(), shots: [take('overload')] },
		question: { ...question(plan.serverNear), shots: [take('question', 0.35)] },
		rethink: { ...rethink, shots: [take('rethink')] },
		server: { ...server(plan), shots: [take('extend'), take('trace', MOVEMENTS.pointer_retrieve.seconds + 0.1)] },
		browser: { ...browser(plan), shots: [take('names')] },
		request: {
			...request(feature, plan),
			shots: [take('request'), take('sent', PRESSING + MOVEMENTS.press.contact + 0.5)],
		},
		copy: { ...copy(feature, plan), shots: [take('copy')] },
		flight: { ...flight(feature, plan), shots: [take('throw'), take('flight', MOVEMENTS.throw.release + 0.16)] },
		run: { ...run(feature, plan), shots: [take('run')] },
		reopen: { ...reopen(feature, plan), shots: [take('reopen')] },
		compare: { ...compare(feature), shots: [take('payoff')] },
		payoff: payoff(feature),
	};
	const [first, ...others] = SUPPLY_BEATS.map((id): BeatPlan => ({ id, caption: words.captions[id], ...plans[id] }));
	return talkOf('adaptive-feature-supply', words.title, supplyHolograms(words, words.title, feature, plan), [
		{ ...first, gestures: [...prologue(feature), ...first.gestures] },
		...others,
	]);
}

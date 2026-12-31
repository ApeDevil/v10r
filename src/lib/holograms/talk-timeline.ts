import { along, distance, pointOnPath } from './hologram-paths.ts';
import { blended, frameOf, type HologramFrame, localToWorld, WORLD, within } from './hologram-placement.ts';
import {
	beatAt,
	type CameraPose,
	type Gesture,
	type Hologram,
	type HologramPoint,
	type HologramTalk,
	type Shot,
	SPEECH_RATE,
	type StrokeLine,
} from './hologram-talk.ts';
import { clamped, eased, paced } from './pace.ts';
import { linesOf } from './slab-lines.ts';

export interface HologramState {
	drawn: number;
	opacity: number;
	glow: number;
	erased: number;
	at: HologramPoint;
	turn: number;
	tilt: number;
	scale: number;
	stretch: number;
	/** How far the glass has spread over the wires; it follows the drawing until a gesture leads it. */
	surface?: number;
	/** Where a spark is on its way along the lines, 0 to 1. */
	pulse: number;
	ride?: { socket: string; offset: HologramPoint; upright: boolean; share: number };
}

export interface HologramPlacement extends HologramFrame {
	stretch: number;
	opacity: number;
	erased: number;
}

/** Finds a place on the figure, such as an open palm, once the figure has its pose. */
export type SocketFinder = (name: string) => HologramFrame | undefined;

export interface ActCue {
	clip: string;
	seconds: number;
	share: number;
}

export interface PresenterCue {
	acts: readonly ActCue[];
	/** Whether the pointer is in the hand. */
	pointing: boolean;
	aloft: number;
	tip?: HologramPoint;
	hold: number;
	light: number;
	/** What the free index finger presses, and how strictly it is held there. */
	press?: { at: HologramPoint; hold: number };
	/** How far the mouth is open to speak, 0 to 1. */
	speaking: number;
	/** Where the head turns while the pointer leads it nowhere: from one place to the next. */
	gaze: { from: HologramPoint | 'viewer'; to: HologramPoint | 'viewer'; share: number };
}

export interface ShotCue {
	shot: Shot;
	camera: CameraPose;
	since: number;
	/** The moment that plays next to this one, and how far its half of the picture is open, 0 to 1. */
	beside?: { seconds: number; open: number };
}

export interface TalkFrame {
	states: ReadonlyMap<string, HologramState>;
	placements: ReadonlyMap<string, HologramPlacement>;
	cue: PresenterCue;
	shot: ShotCue;
	beat: number;
}

const GLASS_FOLLOWS_AFTER = 0.42;

export const surfaceOf = ({ surface, drawn }: HologramState) =>
	surface ?? clamped((drawn - GLASS_FOLLOWS_AFTER) / (1 - GLASS_FOLLOWS_AFTER));

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function statesAt(talk: HologramTalk, seconds: number): Map<string, HologramState> {
	const drawable = new Set(talk.gestures.flatMap((g) => (g.do === 'draw' ? [g.target] : [])));
	const surfaced = new Set(talk.gestures.flatMap((g) => (g.do === 'surface' ? g.targets : [])));
	const states = new Map(
		talk.holograms.map((h): [string, HologramState] => [
			h.id,
			{
				drawn: drawable.has(h.id) ? 0 : 1,
				opacity: 1,
				glow: 0,
				erased: 0,
				at: h.at,
				turn: h.turn ?? 0,
				tilt: h.tilt ?? 0,
				scale: h.scale ?? 1,
				stretch: 1,
				pulse: 0,
				...(surfaced.has(h.id) ? { surface: 0 } : {}),
			},
		]),
	);
	const change = (id: string, next: (state: HologramState) => Partial<HologramState>) => {
		const state = states.get(id);
		if (!state) throw new Error(`Talk "${talk.id}" has a gesture for "${id}", which it does not hold`);
		Object.assign(state, next(state));
	};
	for (const gesture of talk.gestures) {
		if (gesture.at > seconds) {
			if (
				gesture.do === 'stretch' &&
				!talk.gestures.some((g) => g.do === 'stretch' && g.target === gesture.target && g.at <= seconds)
			)
				change(gesture.target, () => ({ stretch: gesture.from }));
			continue;
		}
		const t = paced((seconds - gesture.at) / gesture.for, gesture.pace);
		switch (gesture.do) {
			case 'draw':
				change(gesture.target, () => ({ drawn: t }));
				break;
			case 'glow':
				for (const id of gesture.targets) change(id, (s) => ({ glow: mix(s.glow, gesture.level, t) }));
				break;
			case 'surface':
				for (const id of gesture.targets) change(id, (s) => ({ surface: mix(s.surface ?? 0, gesture.to ?? 1, t) }));
				break;
			case 'pulse':
				for (const id of gesture.targets) change(id, () => ({ pulse: t }));
				break;
			case 'fade':
				for (const id of gesture.targets) change(id, (s) => ({ opacity: mix(s.opacity, gesture.to, t) }));
				break;
			case 'erase':
				for (const id of gesture.targets) change(id, () => ({ erased: t }));
				break;
			case 'turn':
				change(gesture.target, (s) => ({ turn: mix(s.turn, gesture.to, t) }));
				break;
			case 'tilt':
				change(gesture.target, (s) => ({ tilt: mix(s.tilt, gesture.to, t) }));
				break;
			case 'resize':
				change(gesture.target, (s) => ({ scale: mix(s.scale, gesture.to, t) }));
				break;
			case 'stretch':
				change(gesture.target, () => ({ stretch: mix(gesture.from, gesture.to, t) }));
				break;
			case 'move':
				change(gesture.target, (s) => {
					const [x, y, z] = along(s.at, gesture.to, t);
					return { at: [x, y + (gesture.arc ?? 0) * 4 * t * (1 - t), z] };
				});
				break;
			case 'ride': {
				const { socket, offset, upright = false, to } = gesture;
				change(gesture.target, (s) => ({
					ride: {
						socket,
						offset: s.ride?.socket === socket ? along(s.ride.offset, offset, t) : offset,
						upright,
						share: mix(s.ride?.share ?? 0, to, t),
					},
				}));
				break;
			}
			case 'sway':
				for (const [i, id] of gesture.targets.entries()) {
					const ending = eased((gesture.at + gesture.for - seconds) / 0.3);
					const swing = gesture.by * i * eased((seconds - gesture.at) / 0.5) * ending;
					const shift: HologramPoint = [
						swing * Math.sin(seconds * 3.1 - i * 0.55),
						0,
						swing * 0.6 * Math.sin(seconds * 2.3 - i * 0.5 + 1),
					];
					change(id, (s) => ({
						at: moved(s.at, shift),
						...(s.ride ? { ride: { ...s.ride, offset: moved(s.ride.offset, shift) } } : {}),
						turn: s.turn + swing * 1.6 * Math.sin(seconds * 2.7 - i * 0.6 + 2),
					}));
				}
				break;
			default:
				break;
		}
	}
	return states;
}

const moved = (a: HologramPoint, b: HologramPoint): HologramPoint => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

function ridden(own: HologramFrame, ride: NonNullable<HologramState['ride']>, socketOf: SocketFinder): HologramFrame {
	const socket = ride.share > 0 ? socketOf(ride.socket) : undefined;
	if (!socket) return own;
	const { offset, upright, share } = ride;
	const seat: HologramFrame = upright
		? { ...own, origin: moved(socket.origin, offset) }
		: within(socket, { ...own, origin: offset });
	return blended(own, seat, share);
}

export function placementsOf(
	talk: HologramTalk,
	states: ReadonlyMap<string, HologramState>,
	socketOf: SocketFinder = () => undefined,
): Map<string, HologramPlacement> {
	const placements = new Map<string, HologramPlacement>();
	for (const { id, parent } of talk.holograms) {
		const state = states.get(id) as HologramState;
		const above = parent === undefined ? undefined : placements.get(parent);
		if (parent !== undefined && !above) throw new Error(`Hologram "${id}" is listed before its parent "${parent}"`);
		const placed = within(above ?? WORLD, frameOf(state.at, state.turn, state.tilt, state.scale));
		placements.set(id, {
			...(state.ride ? ridden(placed, state.ride, socketOf) : placed),
			stretch: state.stretch,
			opacity: state.opacity * (above?.opacity ?? 1),
			erased: Math.max(state.erased, above?.erased ?? 0),
		});
	}
	return placements;
}

const spanOf = (line: StrokeLine): readonly [number, number] => line.span ?? [0, 1];

export function penAt(hologram: Hologram, drawn: number): HologramPoint {
	const lines = linesOf(hologram);
	if (lines.length === 0) return [0, 0, 0];
	const traced = hologram.shape.kind === 'slab' ? lines.slice(0, 1) : lines;
	let last = traced[0].path[0];
	for (const [index, line] of traced.entries()) {
		const [from, to] = spanOf(line);
		if (drawn <= to) {
			if (drawn >= from) return pointOnPath(line.path, (drawn - from) / (to - from));
			const before = index === 0 ? 0 : spanOf(traced[index - 1])[1];
			return along(last, line.path[0], eased((drawn - before) / (from - before)));
		}
		last = line.path[line.path.length - 1];
	}
	return last;
}

const isTipGesture = (g: Gesture) =>
	g.do === 'touch' ||
	g.do === 'sweep' ||
	(g.do === 'draw' && g.byHand !== false) ||
	(g.do === 'move' && !!g.carriedAt) ||
	(g.do === 'stretch' && !!g.pulledAt);

const PEN_SHARE_OF_SLAB = 0.72;
const inverseEased = (value: number) => 0.5 - Math.sin(Math.asin(1 - 2 * value) / 3);

function tipSpan(talk: HologramTalk, gesture: Gesture): [number, number] {
	if (gesture.do !== 'draw') return [gesture.at, gesture.at + gesture.for];
	const hologram = talk.holograms.find((h) => h.id === gesture.target);
	const share = hologram?.shape.kind === 'slab' ? inverseEased(PEN_SHARE_OF_SLAB) : 1;
	return [gesture.at, gesture.at + gesture.for * share];
}

function tipDuring(talk: HologramTalk, gesture: Gesture, seconds: number): HologramPoint {
	if (gesture.do === 'sweep') return along(gesture.from, gesture.to, eased((seconds - gesture.at) / gesture.for));
	if (gesture.do !== 'draw' && gesture.do !== 'touch' && gesture.do !== 'move' && gesture.do !== 'stretch')
		throw new Error(`"${gesture.do}" does not lead the pointer`);
	const hologram = talk.holograms.find((h) => h.id === gesture.target) as Hologram;
	const placement = placementsOf(talk, statesAt(talk, seconds)).get(gesture.target) as HologramPlacement;
	if (gesture.do === 'draw')
		return localToWorld(placement, penAt(hologram, eased((seconds - gesture.at) / gesture.for)));
	if (gesture.do === 'stretch') {
		const [x, z] = gesture.pulledAt ?? [0, 0];
		const height = hologram.shape.kind === 'slab' ? hologram.shape.size[1] : 0;
		return localToWorld(placement, [x, height * (placement.stretch - 0.5), z]);
	}
	return localToWorld(placement, (gesture.do === 'touch' ? gesture.offset : gesture.carriedAt) ?? [0, 0, 0]);
}

const FREE_AFTER = 2.2;
const APPROACH = 0.7;
const SWING = 0.22;

type Reach = Pick<PresenterCue, 'tip' | 'hold' | 'light'>;

function reachAt(talk: HologramTalk, seconds: number): Reach {
	const led = talk.gestures.filter(isTipGesture).map((gesture) => ({ gesture, span: tipSpan(talk, gesture) }));
	const current = led.findLast(({ span }) => seconds >= span[0] && seconds <= span[1]);
	if (current) return { tip: tipDuring(talk, current.gesture, seconds), hold: 1, light: 1 };
	const cut = shotAt(talk, seconds).at;
	const next = talk.shots.find((shot) => shot.at > seconds)?.at ?? Number.POSITIVE_INFINITY;
	const before = led.findLast(({ span }) => span[1] < seconds && span[1] >= cut);
	const after = led.find(({ span }) => span[0] > seconds && span[0] < next);
	const since = before ? seconds - before.span[1] : Number.POSITIVE_INFINITY;
	const until = after ? after.span[0] - seconds : Number.POSITIVE_INFINITY;
	const from = before && tipDuring(talk, before.gesture, before.span[1]);
	const to = after && tipDuring(talk, after.gesture, after.span[0]);
	if (from && to && since + until <= FREE_AFTER) {
		const t = eased(since / (since + until));
		const [x, y, z] = along(from, to, t);
		const swing = Math.min(SWING, distance(from, to) * 0.45) * 4 * t * (1 - t);
		return { tip: [x, y + swing * 0.3, z + swing], hold: 1, light: 0.6 };
	}
	const leaving = 1 - eased(since / APPROACH);
	const arriving = 1 - eased(until / APPROACH);
	if (leaving > arriving) return { tip: from, hold: leaving, light: 0.6 };
	if (arriving > 0) return { tip: to, hold: arriving, light: 0.6 };
	return { hold: 0, light: 0.6 };
}

function actsAt(talk: HologramTalk, seconds: number): ActCue[] {
	const latest = talk.acts.findLastIndex((act) => act.at <= seconds);
	if (latest === -1) throw new Error(`Talk "${talk.id}" has no act at ${seconds} s`);
	const cueOf = (index: number, share: number): ActCue => {
		const { clip, at, from = 0 } = talk.acts[index];
		return { clip, seconds: seconds - at + from, share };
	};
	const { at, blend = 0 } = talk.acts[latest];
	const share = latest === 0 || blend === 0 ? 1 : eased((seconds - at) / blend);
	return share < 1 ? [cueOf(latest - 1, 1 - share), cueOf(latest, share)] : [cueOf(latest, 1)];
}

function gazeAt(talk: HologramTalk, seconds: number): PresenterCue['gaze'] {
	const looks = talk.gestures.flatMap((g) => (g.do === 'look' && g.at <= seconds ? [g] : []));
	const now = looks.at(-1);
	if (!now) return { from: 'viewer', to: 'viewer', share: 1 };
	return { from: looks.at(-2)?.to ?? 'viewer', to: now.to, share: eased((seconds - now.at) / now.for) };
}

const FINGER_APPROACH = 0.4;

function pressAt(talk: HologramTalk, seconds: number): PresenterCue['press'] {
	const cut = shotAt(talk, seconds).at;
	const gesture = talk.gestures.find(
		(g) =>
			g.do === 'press' && g.at >= cut && seconds > g.at - FINGER_APPROACH && seconds < g.at + g.for + FINGER_APPROACH,
	);
	if (gesture?.do !== 'press') return undefined;
	const place = placementsOf(talk, statesAt(talk, seconds)).get(gesture.target) as HologramPlacement;
	const early = (gesture.at - seconds) / FINGER_APPROACH;
	const late = (seconds - gesture.at - gesture.for) / FINGER_APPROACH;
	return { at: localToWorld(place, gesture.offset ?? [0, 0, 0]), hold: 1 - eased(Math.max(early, late, 0)) };
}

const sampled = (values: readonly number[], at: number) => {
	const before = Math.floor(at);
	return mix(values[before] ?? 0, values[before + 1] ?? 0, at - before);
};

function cueAt(talk: HologramTalk, seconds: number): PresenterCue {
	const press = pressAt(talk, seconds);
	const body = {
		acts: actsAt(talk, seconds),
		gaze: gazeAt(talk, seconds),
		speaking: talk.speech ? sampled(talk.speech, seconds * SPEECH_RATE) : 0,
		...(press ? { press } : {}),
	};
	const retrieve = talk.gestures.find((g) => g.do === 'retrieve');
	const store = talk.gestures.findLast((g) => g.do === 'store');
	const away = { ...body, pointing: false, aloft: 0, hold: 0, light: 0 };
	if (!retrieve || seconds < retrieve.at) return away;
	const ready = retrieve.at + retrieve.for;
	const aloft = Math.max(0, seconds - ready);
	const held = { ...body, pointing: true, aloft };
	if (seconds < ready)
		return { ...held, hold: 0, light: 0.6 * eased(((seconds - retrieve.at) / retrieve.for) * 2 - 1) };
	if (store && seconds >= store.at) {
		const progress = (seconds - store.at) / store.for;
		return progress >= 1 ? away : { ...held, hold: 0, light: 0.6 * (1 - eased(progress * 2)) };
	}
	return { ...held, ...reachAt(talk, seconds) };
}

const mixedPose = (a: CameraPose, b: CameraPose, t: number): CameraPose => ({
	eye: along(a.eye, b.eye, t),
	look: along(a.look, b.look, t),
	lens: mix(a.lens, b.lens, t),
});

function shotAt(talk: HologramTalk, seconds: number): Shot {
	const shot = talk.shots.findLast(({ at }) => at <= seconds) ?? talk.shots[0];
	if (!shot) throw new Error(`Talk "${talk.id}" has no shot`);
	return shot;
}

const OPENING = 0.8;

function besideAt({ beside }: Shot, seconds: number): ShotCue['beside'] {
	if (!beside) return undefined;
	const open = eased((seconds - beside.at) / OPENING) * (1 - eased((seconds - beside.until) / OPENING));
	return open > 0 ? { seconds: beside.from + (seconds - beside.at) * beside.pace, open } : undefined;
}

export function shotCueAt(talk: HologramTalk, seconds: number): ShotCue {
	const shot = shotAt(talk, seconds);
	let camera = shot.camera;
	for (const move of shot.moves ?? [])
		camera = mixedPose(camera, move.to, paced(clamped((seconds - move.at) / move.for), move.pace));
	return { shot, camera, since: seconds - shot.at, beside: besideAt(shot, seconds) };
}

export function talkFrame(talk: HologramTalk, seconds: number): TalkFrame {
	const states = statesAt(talk, seconds);
	return {
		states,
		placements: placementsOf(talk, states),
		cue: cueAt(talk, seconds),
		shot: shotCueAt(talk, seconds),
		beat: beatAt(talk, seconds),
	};
}

import { along, distance, pointOnPath } from './hologram-paths.ts';
import {
	beatAt,
	type Gesture,
	type Hologram,
	type HologramPoint,
	type HologramTalk,
	type StrokeLine,
} from './hologram-talk.ts';
import { linesOf } from './slab-lines.ts';

export interface HologramState {
	drawn: number;
	opacity: number;
	glow: number;
	erased: number;
	at: HologramPoint;
	turn: number;
	scale: number;
	stretch: number;
}

export interface HologramPlacement {
	origin: HologramPoint;
	turn: number;
	scale: number;
	stretch: number;
	opacity: number;
	erased: number;
}

export type Stance = 'idle' | 'retrieve' | 'hold' | 'point' | 'draw' | 'store';

export interface PresenterCue {
	stance: Stance;
	progress: number;
	aloft: number;
	tip?: HologramPoint;
	hold: number;
	light: number;
}

export interface TalkFrame {
	states: ReadonlyMap<string, HologramState>;
	placements: ReadonlyMap<string, HologramPlacement>;
	cue: PresenterCue;
	beat: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const eased = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function localToWorld({ origin, turn, scale }: HologramPlacement, [x, y, z]: HologramPoint): HologramPoint {
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	return [origin[0] + (x * cos + z * sin) * scale, origin[1] + y * scale, origin[2] + (z * cos - x * sin) * scale];
}

function statesAt(talk: HologramTalk, seconds: number): Map<string, HologramState> {
	const drawable = new Set(talk.gestures.flatMap((g) => (g.do === 'draw' ? [g.target] : [])));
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
				scale: h.scale ?? 1,
				stretch: 1,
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
		const t = eased((seconds - gesture.at) / gesture.for);
		switch (gesture.do) {
			case 'draw':
				change(gesture.target, () => ({ drawn: t }));
				break;
			case 'glow':
				for (const id of gesture.targets) change(id, (s) => ({ glow: mix(s.glow, gesture.level, t) }));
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
			default:
				break;
		}
	}
	return states;
}

function placementsOf(talk: HologramTalk, states: ReadonlyMap<string, HologramState>): Map<string, HologramPlacement> {
	const placements = new Map<string, HologramPlacement>();
	for (const { id, parent } of talk.holograms) {
		const own = states.get(id) as HologramState;
		const above = parent === undefined ? undefined : placements.get(parent);
		if (parent !== undefined && !above) throw new Error(`Hologram "${id}" is listed before its parent "${parent}"`);
		placements.set(id, {
			origin: above ? localToWorld(above, own.at) : own.at,
			turn: own.turn + (above?.turn ?? 0),
			scale: own.scale * (above?.scale ?? 1),
			stretch: own.stretch,
			opacity: own.opacity * (above?.opacity ?? 1),
			erased: Math.max(own.erased, above?.erased ?? 0),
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
	g.do === 'touch' || g.do === 'sweep' || (g.do === 'draw' && g.byHand !== false) || (g.do === 'move' && !!g.carriedAt);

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
	if (gesture.do !== 'draw' && gesture.do !== 'touch' && gesture.do !== 'move')
		throw new Error(`"${gesture.do}" does not lead the pointer`);
	const hologram = talk.holograms.find((h) => h.id === gesture.target) as Hologram;
	const placement = placementsOf(talk, statesAt(talk, seconds)).get(gesture.target) as HologramPlacement;
	if (gesture.do === 'draw')
		return localToWorld(placement, penAt(hologram, eased((seconds - gesture.at) / gesture.for)));
	return localToWorld(placement, (gesture.do === 'touch' ? gesture.offset : gesture.carriedAt) ?? [0, 0, 0]);
}

const FREE_AFTER = 2.2;
const APPROACH = 0.7;
const SWING = 0.22;

function cueAt(talk: HologramTalk, seconds: number): PresenterCue {
	const retrieve = talk.gestures.find((g) => g.do === 'retrieve');
	const store = talk.gestures.findLast((g) => g.do === 'store');
	const ready = retrieve ? retrieve.at + retrieve.for : 0;
	const aloft = Math.max(0, seconds - ready);
	const free = { aloft, hold: 0, progress: 0 };
	if (retrieve && seconds < retrieve.at) return { ...free, stance: 'idle', light: 0 };
	if (retrieve && seconds < ready) {
		const progress = (seconds - retrieve.at) / retrieve.for;
		return { ...free, stance: 'retrieve', progress, light: eased(progress * 2 - 1) };
	}
	if (store && seconds >= store.at) {
		const progress = (seconds - store.at) / store.for;
		if (progress >= 1) return { ...free, stance: 'idle', light: 0 };
		return { ...free, stance: 'store', progress, light: 1 - eased(progress * 2) };
	}
	const led = talk.gestures.filter(isTipGesture).map((gesture) => ({ gesture, span: tipSpan(talk, gesture) }));
	const current = led.findLast(({ span }) => seconds >= span[0] && seconds <= span[1]);
	if (current) {
		const drawing = current.gesture.do === 'draw' || current.gesture.do === 'sweep';
		const tip = tipDuring(talk, current.gesture, seconds);
		return { stance: drawing ? 'draw' : 'point', progress: 0, aloft, tip, hold: 1, light: 1 };
	}
	const before = led.findLast(({ span }) => span[1] < seconds);
	const after = led.find(({ span }) => span[0] > seconds);
	const since = before ? seconds - before.span[1] : Number.POSITIVE_INFINITY;
	const until = after ? after.span[0] - seconds : Number.POSITIVE_INFINITY;
	const from = before && tipDuring(talk, before.gesture, before.span[1]);
	const to = after && tipDuring(talk, after.gesture, after.span[0]);
	if (from && to && since + until <= FREE_AFTER) {
		const t = eased(since / (since + until));
		const [x, y, z] = along(from, to, t);
		const swing = Math.min(SWING, distance(from, to) * 0.45) * 4 * t * (1 - t);
		return { stance: 'point', progress: 0, aloft, tip: [x, y + swing * 0.3, z + swing], hold: 1, light: 0.6 };
	}
	const leaving = 1 - eased(since / APPROACH);
	const arriving = 1 - eased(until / APPROACH);
	const resting = { stance: 'hold', progress: 0, aloft, light: 0.6 } as const;
	if (leaving > arriving) return { ...resting, tip: from, hold: leaving };
	if (arriving > 0) return { ...resting, tip: to, hold: arriving };
	return { ...resting, hold: 0 };
}

export function talkFrame(talk: HologramTalk, seconds: number): TalkFrame {
	const states = statesAt(talk, seconds);
	return { states, placements: placementsOf(talk, states), cue: cueAt(talk, seconds), beat: beatAt(talk, seconds) };
}

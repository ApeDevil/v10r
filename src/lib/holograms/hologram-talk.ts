export type HologramPoint = readonly [x: number, y: number, z: number];

export type HologramTone = 'cyan' | 'gold' | 'light' | 'ivory';

export type LabelLook = 'name' | 'title' | 'remark';
export type LabelIcon = 'chart' | 'map' | 'sheet' | 'note' | 'search' | 'dots' | 'check' | 'lights';

export interface StrokeLine {
	path: readonly HologramPoint[];
	dashed?: boolean;
	/** Behind the rest: drawn thin and dim. */
	faint?: boolean;
	/** World units; the shape's usual width when absent. */
	width?: number;
	/** The part of the hologram's drawing during which this line appears, 0 to 1. */
	span?: readonly [from: number, to: number];
}

export type HologramShape =
	| { kind: 'group' }
	| { kind: 'slab'; size: HologramPoint; radius: number; lattice?: boolean }
	| { kind: 'lines'; lines: readonly StrokeLine[] }
	| { kind: 'stroke'; lines: readonly StrokeLine[] }
	| { kind: 'label'; text: string; height: number; maxWidth: number; look: LabelLook; align?: 'left' | 'center' }
	| { kind: 'icon'; icon: LabelIcon; size: number };

/** One thing Velo can make. Its place is relative to the hologram it belongs to. */
export interface Hologram {
	id: string;
	parent?: string;
	at: HologramPoint;
	/** Radians about the vertical axis. */
	turn?: number;
	scale?: number;
	tone?: HologramTone;
	shape: HologramShape;
}

interface Timed {
	at: number;
	for: number;
}

export type Gesture = Timed &
	(
		| { do: 'retrieve' | 'store' }
		| { do: 'draw'; target: string; byHand?: boolean }
		| { do: 'touch'; target: string; offset?: HologramPoint }
		| { do: 'glow'; targets: readonly string[]; level: number }
		| { do: 'fade'; targets: readonly string[]; to: number }
		| { do: 'move'; target: string; to: HologramPoint; arc?: number; carriedAt?: HologramPoint }
		| { do: 'turn'; target: string; to: number }
		| { do: 'resize'; target: string; to: number }
		| { do: 'stretch'; target: string; from: number; to: number }
		| { do: 'erase'; targets: readonly string[] }
		| { do: 'sweep'; from: HologramPoint; to: HologramPoint }
	);

export interface Beat {
	id: string;
	start: number;
	end: number;
	caption: string;
}

/** An explanation as plain data: what appears, what happens to it, and what is said meanwhile. */
export interface HologramTalk {
	id: string;
	title: string;
	holograms: readonly Hologram[];
	gestures: readonly Gesture[];
	beats: readonly Beat[];
	seconds: number;
}

export interface BeatPlan {
	id: string;
	seconds: number;
	caption: string;
	/** Times inside a plan count from the start of its beat. */
	gestures: readonly Gesture[];
}

export function talkOf(
	id: string,
	title: string,
	holograms: readonly Hologram[],
	plans: readonly BeatPlan[],
): HologramTalk {
	const beats: Beat[] = [];
	const gestures: Gesture[] = [];
	let start = 0;
	for (const plan of plans) {
		beats.push({ id: plan.id, start, end: start + plan.seconds, caption: plan.caption });
		for (const gesture of plan.gestures) gestures.push({ ...gesture, at: gesture.at + start });
		start += plan.seconds;
	}
	gestures.sort((a, b) => a.at - b.at);
	return { id, title, holograms, gestures, beats, seconds: start };
}

export const beatAt = (talk: HologramTalk, seconds: number): number => {
	const index = talk.beats.findIndex((beat) => seconds < beat.end);
	return index === -1 ? talk.beats.length - 1 : index;
};

const CLEARING = new Set<Gesture['do']>(['erase', 'store']);

/** The moment that shows a beat's result, for a reader who wants no motion. */
export function stillOf(talk: HologramTalk, beat: number): number {
	const { start, end } = talk.beats[beat];
	const clearing = talk.gestures.filter((g) => g.at >= start && g.at < end && CLEARING.has(g.do));
	return Math.max(start, Math.min(end, ...clearing.map((g) => g.at)) - 0.02);
}

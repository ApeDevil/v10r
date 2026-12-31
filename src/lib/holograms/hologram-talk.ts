export type HologramPoint = readonly [x: number, y: number, z: number];

export type HologramTone = 'cyan' | 'gold' | 'light' | 'ivory';

export type LabelLook = 'name' | 'title' | 'remark';
export type LabelIcon = 'chart' | 'map' | 'sheet' | 'note' | 'search' | 'dots' | 'check' | 'lights' | 'reopen';

export interface StrokeLine {
	path: readonly HologramPoint[];
	dashed?: boolean;
	/** Behind the rest: drawn thin and dim. */
	faint?: boolean;
	/** World units; the shape's usual width when absent. */
	width?: number;
	/** Fades towards its beginning, like something that passed quickly. */
	streak?: boolean;
	/** The part of the hologram's drawing during which this line appears, 0 to 1. */
	span?: readonly [from: number, to: number];
}

export type HologramShape =
	| { kind: 'group' }
	| { kind: 'slab'; size: HologramPoint; radius: number; lattice?: boolean; lit?: boolean }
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
	/** Radians about its own depth axis. */
	tilt?: number;
	scale?: number;
	tone?: HologramTone;
	shape: HologramShape;
}

/** What a talk sounds like is made while it plays, from these. */
export type SoundName =
	| 'click'
	| 'trace'
	| 'sweep'
	| 'tap'
	| 'thud'
	| 'step'
	| 'glass'
	| 'whoosh'
	| 'dock'
	| 'swell'
	| 'creak'
	| 'signal'
	| 'cloth';

export type Pace = 'smooth' | 'steady' | 'fall' | 'spring' | 'whip';

interface Timed {
	at: number;
	for: number;
	pace?: Pace;
}

export type Gesture = Timed &
	(
		| { do: 'retrieve' | 'store' }
		| { do: 'draw'; target: string; byHand?: boolean }
		| { do: 'touch'; target: string; offset?: HologramPoint }
		| { do: 'press'; target: string; offset?: HologramPoint }
		| { do: 'glow'; targets: readonly string[]; level: number }
		| { do: 'surface'; targets: readonly string[]; to?: 0 | 1 }
		| { do: 'pulse'; targets: readonly string[] }
		| { do: 'fade'; targets: readonly string[]; to: number }
		| { do: 'move'; target: string; to: HologramPoint; arc?: number; carriedAt?: HologramPoint }
		| { do: 'turn' | 'tilt' | 'resize'; target: string; to: number }
		| { do: 'stretch'; target: string; from: number; to: number; pulledAt?: readonly [x: number, z: number] }
		| { do: 'ride'; target: string; socket: string; offset: HologramPoint; upright?: boolean; to: 0 | 1 }
		| { do: 'sway'; targets: readonly string[]; by: number }
		| { do: 'look'; to: HologramPoint | 'viewer' }
		| { do: 'erase'; targets: readonly string[] }
		| { do: 'sound'; sound: SoundName; by?: string; note?: number; level?: number }
		| { do: 'sweep'; from: HologramPoint; to: HologramPoint }
	);

/** A movement of the figure, by the name it has in the figure's file. */
export interface Act {
	clip: string;
	at: number;
	/** Seconds in which it takes over from the movement before. */
	blend?: number;
	/** Seconds into the movement at which it begins. */
	from?: number;
}

export interface CameraPose {
	eye: HologramPoint;
	look: HologramPoint;
	/** Height of the picture in degrees. */
	lens: number;
}

/** One take: a cut to a camera, where the figure stands in it, and how the camera moves on. */
export interface Shot {
	at: number;
	camera: CameraPose;
	moves?: readonly (Timed & { to: CameraPose })[];
	figure: { at: HologramPoint; turn: number };
	/** What the lens is focused on, a hologram or a part of the figure, and how soft the rest becomes. */
	focus?: { on: string; softness: number };
	/** Holograms that stay sharp wherever the focus is. */
	sharp?: readonly string[];
	/** Holograms that each lens of the figure's glasses shows, as seen from the front. */
	lenses?: readonly [left: string, right: string];
	/** An earlier moment that plays again next to this one, to be compared with it. */
	beside?: { beat: string; from: number; pace: number; at: number; until: number };
}

export interface Beat {
	id: string;
	start: number;
	end: number;
	caption: string;
	still?: number;
	/** When he begins to say the caption. */
	speaks: number;
}

/** An explanation as plain data: what appears, what happens to it, and what is said meanwhile. */
export interface HologramTalk {
	id: string;
	title: string;
	holograms: readonly Hologram[];
	gestures: readonly Gesture[];
	acts: readonly Act[];
	shots: readonly Shot[];
	beats: readonly Beat[];
	seconds: number;
	/** How loud he speaks, 0 to 1, `SPEECH_RATE` times a second. */
	speech?: readonly number[];
}

export const SPEECH_RATE = 25;

export interface BeatPlan {
	id: string;
	seconds: number;
	caption: string;
	/** Times inside a plan count from the start of its beat. */
	gestures: readonly Gesture[];
	acts?: readonly Act[];
	shots?: readonly Shot[];
	/** Seconds into the beat of the picture that stands for it. */
	still?: number;
	/** Seconds into the beat at which he begins to say its caption. */
	speaks?: number;
}

export function talkOf(
	id: string,
	title: string,
	holograms: readonly Hologram[],
	plans: readonly BeatPlan[],
): HologramTalk {
	const beats: Beat[] = [];
	const gestures: Gesture[] = [];
	const acts: Act[] = [];
	const shots: Shot[] = [];
	let start = 0;
	for (const plan of plans) {
		const { id: beat, seconds, caption, still, speaks = 0 } = plan;
		beats.push({
			id: beat,
			start,
			end: start + seconds,
			caption,
			speaks: start + speaks,
			...(still ? { still: start + still } : {}),
		});
		for (const gesture of plan.gestures) gestures.push({ ...gesture, at: gesture.at + start });
		for (const act of plan.acts ?? []) acts.push({ ...act, at: act.at + start });
		for (const shot of plan.shots ?? [])
			shots.push({
				...shot,
				at: shot.at + start,
				...(shot.beside && {
					beside: {
						...shot.beside,
						from: shot.beside.from + (beats.find((earlier) => earlier.id === shot.beside?.beat)?.start ?? 0),
						at: shot.beside.at + shot.at + start,
						until: shot.beside.until + shot.at + start,
					},
				}),
				moves: shot.moves?.map((move) => ({ ...move, at: move.at + shot.at + start })),
			});
		start += plan.seconds;
	}
	gestures.sort((a, b) => a.at - b.at);
	return { id, title, holograms, gestures, acts, shots, beats, seconds: start };
}

export const beatAt = (talk: HologramTalk, seconds: number): number => {
	const index = talk.beats.findIndex((beat) => seconds < beat.end);
	return index === -1 ? talk.beats.length - 1 : index;
};

const CLEARING = new Set<Gesture['do']>(['erase', 'store']);

/** The moment that shows a beat's result, for a reader who wants no motion. */
export function stillOf(talk: HologramTalk, beat: number): number {
	const { start, end, still } = talk.beats[beat];
	if (still !== undefined) return still;
	const clearing = talk.gestures.filter((g) => g.at >= start && g.at < end && CLEARING.has(g.do));
	return Math.max(start, Math.min(end, ...clearing.map((g) => g.at)) - 0.02);
}

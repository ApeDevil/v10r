import type { Gesture, HologramTalk, SoundName } from './hologram-talk.ts';
import { talkFrame } from './talk-timeline.ts';
import { MOVEMENTS, stepsOf } from './velo-acts.ts';

/** One sound of a talk: when, how long, how high on the scale, how loud, and from which side, -1 to 1. */
export interface SoundCue {
	at: number;
	for: number;
	sound: SoundName;
	note: number;
	level: number;
	side: number;
}

type Sounding = Pick<SoundCue, 'at' | 'for' | 'sound'> & Partial<Pick<SoundCue, 'note' | 'level'>>;

const SIDE_REACH = 1.8;

function soundsOf(gesture: Gesture): Sounding[] {
	const { at, for: seconds } = gesture;
	switch (gesture.do) {
		case 'sound':
			return [{ note: 0, level: 1, ...gesture }].map(({ sound, note, level }) => ({
				at,
				for: seconds,
				sound,
				note,
				level,
			}));
		case 'retrieve': {
			const { extend_1, extend_2, extend_3, ready } = MOVEMENTS.pointer_retrieve;
			return [extend_1, extend_2, extend_3, ready].map((moment, note) => ({
				at: at + moment,
				for: 0.12,
				sound: 'click',
				note,
			}));
		}
		case 'store': {
			const { shut, pocket } = MOVEMENTS.pointer_store;
			return [
				...[3, 2, 1, 0].map((note, i): Sounding => ({ at: at + shut + i * 0.055, for: 0.12, sound: 'click', note })),
				{ at: at + pocket, for: 0.25, sound: 'cloth' },
			];
		}
		case 'draw':
			return gesture.byHand === false ? [] : [{ at, for: seconds, sound: 'trace' }];
		case 'surface':
			return [{ at, for: seconds, sound: 'sweep' }];
		case 'press':
			return [{ at: at + 0.05, for: 0.2, sound: 'tap' }];
		case 'pulse':
			return [{ at, for: seconds, sound: 'signal' }];
		default:
			return [];
	}
}

const targetOf = (gesture: Gesture) =>
	'target' in gesture ? gesture.target : gesture.do === 'sound' ? gesture.by : undefined;

/** Everything to be heard in a talk besides the voice, read from what happens in it. */
export function scoreOf(talk: HologramTalk): SoundCue[] {
	const steps = talk.acts.flatMap(({ clip, at }) =>
		stepsOf(clip).map(
			(moment, i): SoundCue => ({ at: at + moment, for: 0.15, sound: 'step', note: i % 2, level: 1, side: 0 }),
		),
	);
	return talk.gestures
		.flatMap((gesture) =>
			soundsOf(gesture).map((cue): SoundCue => {
				const target = targetOf(gesture);
				const { placements, shot } = talkFrame(talk, cue.at);
				const place = target && placements.get(target)?.origin;
				const side = place ? Math.max(-1, Math.min(1, (place[0] - shot.camera.look[0]) / SIDE_REACH)) : 0;
				return { note: 0, level: 1, ...cue, side };
			}),
		)
		.concat(steps)
		.toSorted((a, b) => a.at - b.at);
}

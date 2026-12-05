/**
 * Playing an operating sequence, as a value and pure steps on it: no timer and no frame loop.
 * Whoever owns the clock (`PlaybackClock`) feeds it seconds; whoever draws reads `elapsed` and
 * the step. Paused, nothing changes, so nothing needs drawing.
 *
 * Speed is a reading aid and is never a measurement: a playback at twice the speed says nothing
 * about how fast anything happens in a machine.
 */
export const PLAYBACK_SPEEDS = [0.5, 1, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** Seconds, at speed 1, a step stays on show before the sequence advances by itself. */
export const STEP_SECONDS = 8;

export interface Playback {
	playing: boolean;
	/** Seconds the picture has been at work, at the speed it was played at. */
	elapsed: number;
	/** The step on show, by position; the whole sequence at once when absent. */
	step?: number;
	/** Seconds the step on show has been shown. */
	stepElapsed: number;
	speed: PlaybackSpeed;
	/** Whether the sequence moves on to the next step by itself. */
	advancing: boolean;
}

export const playbackAtRest = (playing: boolean, step?: number): Playback => ({
	playing,
	elapsed: 0,
	...(step === undefined ? {} : { step }),
	stepElapsed: 0,
	speed: 1,
	advancing: step === undefined,
});

/** The playback `seconds` of real time later, for a sequence of `steps` steps. */
export function advanced(playback: Playback, seconds: number, steps: number): Playback {
	if (!playback.playing || seconds <= 0) return playback;
	const passed = seconds * playback.speed;
	const next = { ...playback, elapsed: playback.elapsed + passed };
	if (playback.step === undefined || !playback.advancing || steps === 0) return next;
	next.stepElapsed = playback.stepElapsed + passed;
	if (next.stepElapsed >= STEP_SECONDS) {
		next.step = (playback.step + 1) % steps;
		next.stepElapsed = 0;
	}
	return next;
}

/** The reader picks a step (or the whole sequence): it stays until they pick another. */
export const atStep = (playback: Playback, step: number | undefined): Playback => ({
	...playback,
	...(step === undefined ? { step: undefined } : { step }),
	stepElapsed: 0,
	advancing: false,
});

/** One step on or back, round the sequence; from the whole sequence, the first or the last step. */
export function stepped(playback: Playback, by: 1 | -1, steps: number): Playback {
	if (steps === 0) return playback;
	const from = playback.step ?? (by === 1 ? -1 : steps);
	return atStep(playback, (from + by + steps) % steps);
}

/** From the top: the first step, playing, moving on by itself. */
export const restarted = (playback: Playback, steps: number): Playback => ({
	...playback,
	playing: true,
	elapsed: 0,
	...(steps > 0 ? { step: 0 } : { step: undefined }),
	stepElapsed: 0,
	advancing: steps > 0,
});

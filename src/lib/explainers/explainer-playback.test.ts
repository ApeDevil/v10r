import { describe, expect, it } from 'vitest';
import { advanced, atStep, playbackAtRest, restarted, STEP_SECONDS, stepped } from './explainer-playback.ts';

describe('explainer playback', () => {
	it('does not move while paused: the same value comes back, so nothing is redrawn', () => {
		const paused = playbackAtRest(false);
		expect(advanced(paused, 5, 4)).toBe(paused);
	});

	it('counts playback seconds at its speed', () => {
		const playing = { ...playbackAtRest(true), speed: 2 as const };
		expect(advanced(playing, 1.5, 4).elapsed).toBe(3);
	});

	it('shows the whole sequence until a step is picked, and never advances out of it', () => {
		const whole = advanced(playbackAtRest(true), STEP_SECONDS * 3, 4);
		expect(whole.step).toBeUndefined();
	});

	it('moves on to the next step by itself, round the sequence', () => {
		let playback = restarted(playbackAtRest(false), 4);
		expect(playback).toMatchObject({ playing: true, step: 0, advancing: true, elapsed: 0 });
		const seen: (number | undefined)[] = [];
		for (let second = 0; second < STEP_SECONDS * 4; second++) {
			playback = advanced(playback, 1, 4);
			seen.push(playback.step);
		}
		expect([...new Set(seen)]).toEqual([0, 1, 2, 3]);
		expect(playback.step).toBe(0);
	});

	it('stays on a step the reader picked', () => {
		const picked = atStep(restarted(playbackAtRest(false), 4), 2);
		expect(picked.advancing).toBe(false);
		expect(advanced(picked, STEP_SECONDS * 2, 4).step).toBe(2);
	});

	it('steps on and back round the sequence, from the whole sequence to its first or last step', () => {
		const whole = playbackAtRest(false);
		expect(stepped(whole, 1, 4).step).toBe(0);
		expect(stepped(whole, -1, 4).step).toBe(3);
		expect(stepped(atStep(whole, 3), 1, 4).step).toBe(0);
		expect(stepped(atStep(whole, 0), -1, 4).step).toBe(3);
		expect(stepped(whole, 1, 0)).toBe(whole);
	});

	it('starts a sequence without steps again as the whole picture', () => {
		expect(restarted({ ...playbackAtRest(true), elapsed: 9 }, 0)).toMatchObject({ elapsed: 0, playing: true });
		expect(restarted(playbackAtRest(true), 0).step).toBeUndefined();
	});
});

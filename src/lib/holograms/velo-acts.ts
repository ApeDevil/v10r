import type { Act, BeatPlan } from './hologram-talk.ts';

/** Seconds of Velo's movements, as they are in his file; the tests compare them. */
export const ACT_SECONDS = {
	carry_build: 4.5,
	carry_drop: 1.583,
	rethink: 3.583,
	pointer_retrieve: 2.667,
	draw_lunge: 1.25,
	inspect_in: 1.5,
	inspect_out: 1,
	flick: 1.417,
	flick_back: 1,
	pointer_store: 2.5,
	present_in: 1,
	present_out: 1,
	resolve_in: 2.5,
} as const;

/** The moment in which the pointer strikes, in seconds into `flick`. */
export const STRIKE = 0.56;

const JOIN = 0.1;

/** Movements one after the other, and at last one that goes on. */
export function inTurn(at: number, once: readonly (keyof typeof ACT_SECONDS)[], then?: string): Act[] {
	const acts: Act[] = [];
	let start = at;
	for (const clip of once) {
		acts.push({ clip, at: start, blend: JOIN });
		start += ACT_SECONDS[clip];
	}
	return then ? [...acts, { clip: then, at: start, blend: JOIN }] : acts;
}

type Movement = Required<Pick<BeatPlan, 'gestures' | 'acts'>>;

export const takePointer = (at: number): Movement => ({
	gestures: [{ do: 'retrieve', at, for: ACT_SECONDS.pointer_retrieve }],
	acts: inTurn(at, ['pointer_retrieve'], 'pointer_hold'),
});

export const storePointer = (at: number, then: string = 'idle'): Movement => ({
	gestures: [{ do: 'store', at, for: ACT_SECONDS.pointer_store }],
	acts: inTurn(at, ['pointer_store'], then),
});

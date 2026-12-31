import type { Act, BeatPlan } from './hologram-talk.ts';

/** Velo's movements that end, as they are in his file: how long each takes and when its moments come. */
export const MOVEMENTS = {
	carry_build: {
		seconds: 3.8,
		land_1: 0.5,
		land_2: 1.08,
		land_3: 1.66,
		land_4: 2.24,
		land_5: 2.82,
		step_l: 1.46,
		step_r: 2.62,
	},
	carry_totter: { seconds: 1.8, tip: 0.4, catch: 0.98, step_l: 0.98, step_l_2: 1.8 },
	carry_drop: { seconds: 1.42, release: 0.16, step_r: 0.62, step_l: 0.86 },
	skeptic: { seconds: 2.2, step_l: 1.05, step_r: 1.25 },
	discover: { seconds: 1.8, see: 0.24 },
	pointer_retrieve: {
		seconds: 1.96,
		extend_1: 1.12,
		extend_2: 1.25,
		extend_3: 1.38,
		ready: 1.55,
		step_r: 0.84,
		step_l: 1.05,
	},
	draw_lunge: { seconds: 1.25, step_l: 0.6, step_r: 0.86 },
	lunge_out: { seconds: 1.21, step_r: 0.47, step_l: 0.72 },
	conduct: { seconds: 1.8, start: 0.58, end: 1.2 },
	pointer_store: { seconds: 1.8, shut: 0.72, pocket: 1.45, step_l: 0.99, step_r: 1.18 },
	press: { seconds: 1.42, contact: 0.74, step_l: 0.52, step_l_2: 1.16 },
	call_in: { seconds: 1.58, catch: 1.05 },
	throw: {
		seconds: 1.8,
		load: 0.72,
		release: 0.98,
		settle: 1.34,
		step_r: 0.48,
		step_l: 0.66,
		step_r_2: 0.98,
		step_r_3: 1.57,
		step_l_2: 1.8,
	},
	satisfied: { seconds: 2.42, nod: 1.12 },
	balance_in: { seconds: 2, toss: 0.82, land: 1.36 },
	balance_nudge: { seconds: 1.58, touch: 0.78 },
} as const;
export type Movement = keyof typeof MOVEMENTS;

export function stepsOf(clip: string): number[] {
	const moments: Record<string, number> = clip in MOVEMENTS ? MOVEMENTS[clip as Movement] : {};
	return Object.entries(moments).flatMap(([moment, at]) => (moment.startsWith('step_') ? [at] : []));
}

const JOIN = 0.12;

/** Movements one after the other, and at last one that goes on. */
export function inTurn(at: number, once: readonly Movement[], then?: string): Act[] {
	const acts: Act[] = [];
	let start = at;
	for (const clip of once) {
		acts.push({ clip, at: start, blend: JOIN });
		start += MOVEMENTS[clip].seconds;
	}
	return then ? [...acts, { clip: then, at: start, blend: JOIN }] : acts;
}

type Handling = Required<Pick<BeatPlan, 'gestures' | 'acts'>>;

export const takePointer = (at: number): Handling => ({
	gestures: [{ do: 'retrieve', at, for: MOVEMENTS.pointer_retrieve.seconds }],
	acts: inTurn(at, ['pointer_retrieve'], 'pointer_hold'),
});

export const storePointer = (at: number, then: string = 'idle'): Handling => ({
	gestures: [{ do: 'store', at, for: MOVEMENTS.pointer_store.seconds }],
	acts: inTurn(at, ['pointer_store'], then),
});

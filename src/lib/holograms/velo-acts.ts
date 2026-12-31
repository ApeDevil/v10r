import type { Act, BeatPlan } from './hologram-talk.ts';

/** Velo's movements that end, as they are in his file: how long each takes and when its moments come. */
export const MOVEMENTS = {
	carry_build: { seconds: 3.8, land_1: 0.5, land_2: 1.1, land_3: 1.7, land_4: 2.3, land_5: 2.9 },
	carry_totter: { seconds: 1.8, tip: 0.5, catch: 1.1 },
	carry_drop: { seconds: 1.4, release: 0.1 },
	skeptic: { seconds: 2.2 },
	discover: { seconds: 1.8 },
	pointer_retrieve: { seconds: 2, extend_1: 1.1, extend_2: 1.25, extend_3: 1.4, extend_4: 1.55, ready: 1.7 },
	draw_lunge: { seconds: 1.25 },
	conduct: { seconds: 1.8, start: 0.4, end: 1.3 },
	pointer_store: { seconds: 1.8, shut: 0.6, pocket: 1.4 },
	press: { seconds: 1.4, contact: 0.7 },
	call_in: { seconds: 1.6, catch: 1.1 },
	throw: { seconds: 1.8, load: 0.6, release: 0.95, settle: 1.5 },
	satisfied: { seconds: 1.5 },
	balance_in: { seconds: 2, toss: 0.4, land: 1.1 },
	balance_nudge: { seconds: 1.6, touch: 0.6 },
} as const;
export type Movement = keyof typeof MOVEMENTS;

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

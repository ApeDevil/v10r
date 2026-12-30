import type { Pace } from './hologram-talk.ts';

const LANDING = 0.72;
const BOUNCE = 0.045;

export const clamped = (value: number) => Math.min(1, Math.max(0, value));
export const eased = (t: number) => clamped(t) ** 2 * (3 - 2 * clamped(t));

const PACES: Record<Pace, (t: number) => number> = {
	smooth: eased,
	steady: (t) => t,
	fall: (t) => (t < LANDING ? (t / LANDING) ** 2 : 1 - BOUNCE * Math.sin((Math.PI * (t - LANDING)) / (1 - LANDING))),
	spring: (t) => 1 - Math.exp(-6 * t) * Math.cos(9 * t) * (1 - t),
	whip: (t) => t ** 2.6,
};

export const paced = (t: number, pace: Pace = 'smooth') => PACES[pace](clamped(t));

/**
 * What the glyph laboratory lets a reviewer vary about motion, as whole numbers that fit in a
 * link, and the five **motion variants** the review compares. A variant is a set of these
 * settings and nothing else: all five run on the same operations, schedule and clock.
 */
import { MOTION_POLICY, MOTION_TIMINGS, type MotionPolicy, type MotionTiming } from '#lib/glyphs/motion-schedule.ts';

export interface MotionSettings {
	ambient: boolean;
	functional: boolean;
	timing: MotionTiming;
	/** Degrees to either side. */
	amplitude: number;
	/** Seconds one full swing takes when it runs continuously. */
	swing: number;
	/** Intermittent only: one side and back per beat. */
	glance: boolean;
	/** Percent of the stated speed: a fan's, and a flow's. */
	fan: number;
	flow: number;
	/** Flows run against their stated heading: to see that a direction reads as one. */
	reversed: boolean;
	/** Percent of a pulse's stated depth. */
	pulse: number;
	/** Tenths of a second a glyph moves for, and seconds it rests at least, under intermittent timing. */
	active: number;
	rest: number;
	/** The most glyphs in motion at once under intermittent timing. */
	most: number;
	/** Seconds the whole stage stands still, at least, between two rounds. */
	lull: number;
	/** Pictures per second. */
	rate: number;
}

const STANDARD: MotionSettings = {
	ambient: MOTION_POLICY.ambient,
	functional: MOTION_POLICY.functional,
	timing: MOTION_POLICY.timing,
	amplitude: MOTION_POLICY.amplitude,
	swing: MOTION_POLICY.swing,
	glance: MOTION_POLICY.glance,
	fan: 100,
	flow: 100,
	reversed: false,
	pulse: 100,
	active: Math.round(MOTION_POLICY.active * 10),
	rest: MOTION_POLICY.rest,
	most: MOTION_POLICY.most,
	lull: MOTION_POLICY.lull,
	rate: MOTION_POLICY.rate,
};

/**
 * - `a`: static, the deployed behaviour before motion;
 * - `b`: ambient only, continuous;
 * - `c`: functional only, continuous;
 * - `d`: both, continuous;
 * - `e`: both, intermittent: the proposed standard (`MOTION_POLICY`).
 */
export const MOTION_VARIANTS = {
	a: { ...STANDARD, ambient: false, functional: false },
	b: { ...STANDARD, functional: false, timing: 'continuous' },
	c: { ...STANDARD, ambient: false, timing: 'continuous' },
	d: { ...STANDARD, timing: 'continuous' },
	e: STANDARD,
} as const satisfies Record<string, MotionSettings>;
export type MotionVariant = keyof typeof MOTION_VARIANTS;
export const MOTION_VARIANT_IDS = Object.keys(MOTION_VARIANTS) as MotionVariant[];
export const STANDARD_VARIANT: MotionVariant = 'e';

/** What each number may be: lowest, highest. */
export const MOTION_RANGES = {
	amplitude: [0, 15],
	swing: [4, 16],
	fan: [25, 300],
	flow: [25, 300],
	pulse: [0, 200],
	active: [10, 80],
	rest: [2, 20],
	most: [1, 6],
	lull: [0, 20],
	rate: [6, 60],
} as const satisfies Partial<Record<keyof MotionSettings, readonly [number, number]>>;
type NumericKey = keyof typeof MOTION_RANGES;
const NUMBERS = Object.keys(MOTION_RANGES) as NumericKey[];
const SWITCHES = ['ambient', 'functional', 'glance', 'reversed'] as const;

export function policyOf(settings: MotionSettings): MotionPolicy {
	return {
		ambient: settings.ambient,
		functional: settings.functional,
		timing: settings.timing,
		active: settings.active / 10,
		rest: settings.rest,
		most: settings.most,
		lull: settings.lull,
		rate: settings.rate,
		amplitude: settings.amplitude,
		swing: settings.swing,
		glance: settings.glance,
		pace: {
			rotate: settings.fan / 100,
			flow: ((settings.reversed ? -1 : 1) * settings.flow) / 100,
			pulse: 1,
		},
		depth: settings.pulse / 100,
	};
}

const differences = (settings: MotionSettings, from: MotionSettings): (keyof MotionSettings)[] =>
	(Object.keys(settings) as (keyof MotionSettings)[]).filter((key) => settings[key] !== from[key]);

/** The variant these settings are, when they are exactly one. */
export const variantOf = (settings: MotionSettings): MotionVariant | undefined =>
	MOTION_VARIANT_IDS.find((id) => differences(settings, MOTION_VARIANTS[id]).length === 0);

/** A variant (`motion=c`; the standard when absent) with whatever else the link changes. Unknown values are ignored. */
export function motionFromQuery(query: Pick<URLSearchParams, 'get'>): MotionSettings {
	const variant = MOTION_VARIANT_IDS.find((id) => id === query.get('motion')) ?? STANDARD_VARIANT;
	const settings: MotionSettings = { ...MOTION_VARIANTS[variant] };
	for (const key of SWITCHES) {
		const value = query.get(key);
		if (value === '1' || value === '0') settings[key] = value === '1';
	}
	const timing = query.get('timing');
	if (MOTION_TIMINGS.includes(timing as MotionTiming)) settings.timing = timing as MotionTiming;
	for (const key of NUMBERS) {
		const value = Number(query.get(key) ?? Number.NaN);
		const [low, high] = MOTION_RANGES[key];
		if (Number.isFinite(value)) settings[key] = Math.min(high, Math.max(low, Math.round(value)));
	}
	return settings;
}

/** The shortest query that reproduces `settings`: the nearest variant, and what differs from it. */
export function queryOfMotion(settings: MotionSettings): URLSearchParams {
	const query = new URLSearchParams();
	let nearest = STANDARD_VARIANT;
	for (const id of MOTION_VARIANT_IDS)
		if (differences(settings, MOTION_VARIANTS[id]).length < differences(settings, MOTION_VARIANTS[nearest]).length)
			nearest = id;
	if (nearest !== STANDARD_VARIANT) query.set('motion', nearest);
	for (const key of differences(settings, MOTION_VARIANTS[nearest])) {
		const value = settings[key];
		query.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
	}
	return query;
}

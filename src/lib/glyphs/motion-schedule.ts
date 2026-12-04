/**
 * When glyphs move: a **motion policy** and the **beats** it gives at a moment. Pure, like the
 * rest of the kernel: which glyphs are in motion and how far along is a function of the policy,
 * the glyphs on show and the seconds since the stage came to rest. Nothing here owns a timer;
 * whoever does (`motion-clock.state.svelte.ts`) asks for the beats of now and, when there are none,
 * how long to sleep. That is what keeps a resting stage at zero frames.
 *
 * What a feature does is stated on the feature (`FeatureMotion`). A policy never changes that:
 * it decides whether, when and at what pace it is shown.
 */
import type { FeatureMotion, MotionKind } from './glyph-definition.ts';
import { foldOf, oscillation, poseInMotion, restNear } from './glyph-motion.ts';
import type { GlyphPose } from './glyph-pose.ts';
import type { GlyphLayout } from './glyph-transition.ts';

/**
 * - `continuous`: every glyph on show moves all the time. A yardstick, not a default.
 * - `intermittent`: a few glyphs at a time move for a moment and rest; the others stand still.
 * - `attention`: a glyph moves only while it has the reader's attention (pointer or focus).
 *
 * A glyph with the reader's attention shows what it does under `intermittent` as well.
 */
export const MOTION_TIMINGS = ['continuous', 'intermittent', 'attention'] as const;
export type MotionTiming = (typeof MOTION_TIMINGS)[number];

export interface MotionPolicy {
	/** Ambient motion: a glyph turns a little about its vertical axis. */
	ambient: boolean;
	/** Functional motion: features do what their definitions say they do. */
	functional: boolean;
	timing: MotionTiming;
	/** Seconds a glyph moves for, and at least rests for, under `intermittent`. */
	active: number;
	rest: number;
	/** The most glyphs in motion at once under `intermittent`. */
	most: number;
	/** Seconds the whole stage stands still, at least, between two rounds under `intermittent`. */
	lull: number;
	/** Pictures per second while anything moves. */
	rate: number;
	/** Ambient: degrees to either side, and the seconds a full swing takes when it runs continuously. */
	amplitude: number;
	swing: number;
	/** Ambient, intermittent: one side and back per beat, alternating, instead of both sides. */
	glance: boolean;
	/** How fast each kind runs against its stated period; a negative pace runs it backwards. */
	pace: Readonly<Record<MotionKind, number>>;
	/** A pulse's stated depth is multiplied by this. */
	depth: number;
}

/** The proposed standard: a calm stage on which, now and then, one or two glyphs show what they do. */
export const MOTION_POLICY: MotionPolicy = {
	ambient: true,
	functional: true,
	timing: 'intermittent',
	active: 3.6,
	rest: 9,
	most: 2,
	lull: 8,
	rate: 30,
	amplitude: 8,
	swing: 10,
	glance: true,
	pace: { rotate: 1, flow: 1, pulse: 1 },
	depth: 1,
};

/** One glyph in motion at one moment. */
export interface MotionBeat {
	/** The layout item's key. */
	key: string;
	/** Seconds this glyph has been moving. */
	seconds: number;
	/** How far through an intermittent beat it is, 0–1; absent when it moves without an end. */
	progress?: number;
	/** Which of its beats this is, counted from 0: an ambient glance changes sides with it. */
	count: number;
	/** Set for a glyph that moves because it has the reader's attention: it shows what it does and does not turn. */
	attended?: true;
	/** Coming to rest ahead of time (an unfold is waiting): how far, 0–1. */
	settling?: number;
}

export interface MotionMoment {
	beats: readonly MotionBeat[];
	/** With no beat: seconds until the next one begins; `Infinity` when none ever will. */
	wait: number;
}

/** Seconds a stage stands still after coming to rest, before its first round. */
const LEAD = 0.8;

const smooth = (u: number): number => u * u * (3 - 2 * u);

/**
 * The beats at `seconds` since the stage came to rest. `keys` are the glyphs that may move, in
 * the order they stand; `attended` is the one that has the reader's attention, since `since`.
 *
 * Under `intermittent` the stage alternates between a **round** and a lull. In a round the next
 * `most` glyphs move, one starting after the other so their beats overlap instead of coinciding;
 * then nothing moves for at least `lull` seconds, and for longer when that is what it takes for
 * every glyph to rest `rest` seconds between two beats of its own.
 */
export function beatsAt(
	policy: MotionPolicy,
	keys: readonly string[],
	seconds: number,
	attended?: { key: string; since: number },
): MotionMoment {
	if (!policy.ambient && !policy.functional) return { beats: [], wait: Number.POSITIVE_INFINITY };
	const attention: MotionBeat[] =
		attended && policy.functional && policy.timing !== 'continuous' && keys.includes(attended.key)
			? [{ key: attended.key, seconds: Math.max(0, seconds - attended.since), count: 0, attended: true }]
			: [];
	if (policy.timing === 'attention') return { beats: attention, wait: Number.POSITIVE_INFINITY };
	if (keys.length === 0) return { beats: [], wait: Number.POSITIVE_INFINITY };
	if (policy.timing === 'continuous')
		return { beats: keys.map((key) => ({ key, seconds: Math.max(0, seconds), count: 0 })), wait: 0 };

	const together = Math.max(1, Math.min(Math.round(policy.most), keys.length));
	const stagger = policy.active / together;
	const round = policy.active + (together - 1) * stagger;
	// Two beats of one glyph are at least this many rounds apart, whatever the count of glyphs.
	const apart = Math.max(1, Math.floor(keys.length / together));
	const period = Math.max(round + policy.lull, (policy.rest + round) / apart);
	const since = seconds - LEAD;
	if (since < 0) return { beats: attention, wait: attention.length > 0 ? 0 : -since };
	const rounds = Math.floor(since / period);
	const into = since - rounds * period;
	const beats: MotionBeat[] = [...attention];
	let wait = period - into;
	for (let place = 0; place < together; place++) {
		const begins = place * stagger;
		if (into < begins) wait = Math.min(wait, begins - into);
		if (into < begins || into >= begins + policy.active) continue;
		const turn = rounds * together + place;
		const key = keys[turn % keys.length];
		if (beats.some((beat) => beat.key === key)) continue;
		beats.push({
			key,
			seconds: into - begins,
			progress: (into - begins) / policy.active,
			count: Math.floor(turn / keys.length),
		});
	}
	return { beats, wait: beats.length > 0 ? 0 : wait };
}

/**
 * The phase of a feature's motion in a beat. A beat with an end runs a whole number of cycles
 * (of rest poses, for a picture that repeats within a turn), eased in and out, so it begins and
 * ends in the pose the definition states. A glyph coming to rest early goes to the nearest one.
 */
export function phaseIn(beat: MotionBeat, policy: MotionPolicy, motion: FeatureMotion): number {
	const pace = policy.pace[motion.kind];
	if (pace === 0) return 0;
	const fold = foldOf(motion);
	const cycles = Math.max(1, Math.round((policy.active * Math.abs(pace) * fold) / motion.period)) / fold;
	const phase =
		beat.progress === undefined
			? (beat.seconds * pace) / motion.period
			: Math.sign(pace) * cycles * smooth(beat.progress);
	return beat.settling === undefined ? phase : phase + (restNear(phase, fold) - phase) * smooth(beat.settling);
}

/** The angle, in radians, a glyph is turned by in a beat. A glyph with the reader's attention holds still. */
export function swayIn(beat: MotionBeat, policy: MotionPolicy): number {
	if (!policy.ambient || beat.attended) return 0;
	const phase =
		beat.progress === undefined
			? beat.seconds / policy.swing
			: policy.glance
				? (beat.count % 2) / 2 + smooth(beat.progress) / 2
				: smooth(beat.progress) * Math.max(1, Math.round(policy.active / policy.swing));
	return oscillation(policy.amplitude, phase) * (1 - smooth(beat.settling ?? 0));
}

/** A glyph's pose in a beat: its features at their phases. The turn is the layout's to apply. */
export function poseIn(pose: GlyphPose, beat: MotionBeat, policy: MotionPolicy): GlyphPose {
	if (!policy.functional || !pose.motions) return pose;
	const stated =
		policy.depth === 1
			? pose
			: {
					...pose,
					motions: pose.motions.map(({ feature, motion }) => ({
						feature,
						motion: motion.kind === 'pulse' ? { ...motion, depth: Math.min(1, motion.depth * policy.depth) } : motion,
					})),
				};
	return poseInMotion(stated, (motion) => phaseIn(beat, policy, motion));
}

/** The layout with the glyphs of these beats in motion; every other item is the item itself. */
export function layoutInMotion(layout: GlyphLayout, beats: readonly MotionBeat[], policy: MotionPolicy): GlyphLayout {
	if (beats.length === 0) return layout;
	const byKey = new Map(beats.map((beat) => [beat.key, beat]));
	return {
		items: layout.items.map((item) => {
			const beat = byKey.get(item.key);
			if (!beat) return item;
			const pose = poseIn(item.pose, beat, policy);
			const yaw = swayIn(beat, policy);
			return pose === item.pose && yaw === 0 ? item : { ...item, pose, ...(yaw === 0 ? {} : { yaw }) };
		}),
	};
}

/** Whether a pose has anything to show under a policy: a turn, or a feature that does something. */
export const movesUnder = (pose: GlyphPose, policy: MotionPolicy): boolean =>
	policy.ambient || (policy.functional && (pose.motions?.length ?? 0) > 0);

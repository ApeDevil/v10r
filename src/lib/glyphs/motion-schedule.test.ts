import { describe, expect, it } from 'vitest';
import type { FeatureMotion } from './glyph-definition.ts';
import { box, cylinder, feature, type GlyphDefinition, glyphLibrary, prism } from './glyph-definition.ts';
import { poseOf } from './glyph-pose.ts';
import { type GlyphLayout, layoutPose } from './glyph-transition.ts';
import {
	beatsAt,
	layoutInMotion,
	MOTION_POLICY,
	type MotionBeat,
	type MotionPolicy,
	movesUnder,
	phaseIn,
	swayIn,
} from './motion-schedule.ts';

const KEYS = ['a', 'b', 'c', 'd', 'e'];
const fan: FeatureMotion = { kind: 'rotate', axis: 'z', about: [0, 0, 0], period: 2.4, fold: 4 };
const stream: FeatureMotion = { kind: 'flow', along: ['+x'], travel: 0.1, period: 2.4 };
const policy = (changes: Partial<MotionPolicy>): MotionPolicy => ({ ...MOTION_POLICY, ...changes });
const sampled = (run: (seconds: number) => void, until = 240, step = 0.05) => {
	for (let seconds = 0; seconds < until; seconds += step) run(seconds);
};

describe('the beats of a moment', () => {
	it('are none, for ever, when both kinds of motion are off', () => {
		expect(beatsAt(policy({ ambient: false, functional: false }), KEYS, 5)).toEqual({
			beats: [],
			wait: Number.POSITIVE_INFINITY,
		});
		expect(beatsAt(MOTION_POLICY, [], 5).wait).toBe(Number.POSITIVE_INFINITY);
	});

	it('are every glyph under continuous timing', () => {
		const moment = beatsAt(policy({ timing: 'continuous' }), KEYS, 5);
		expect(moment.beats.map((beat) => beat.key)).toEqual(KEYS);
		expect(moment.beats.every((beat) => beat.progress === undefined && beat.seconds === 5)).toBe(true);
	});

	it('are a pure function of the moment', () => {
		expect(beatsAt(MOTION_POLICY, KEYS, 12.3)).toEqual(beatsAt(MOTION_POLICY, KEYS, 12.3));
	});
});

describe('intermittent timing', () => {
	it('never has more glyphs in motion than the policy allows', () => {
		for (const most of [1, 2, 3]) {
			let seen = 0;
			sampled((seconds) => {
				const { beats } = beatsAt(policy({ most }), KEYS, seconds);
				seen = Math.max(seen, beats.length);
				expect(new Set(beats.map((beat) => beat.key)).size).toBe(beats.length);
			});
			expect(seen).toBe(most);
		}
	});

	it('gives every glyph its turn, and at least the stated rest between two of its own', () => {
		for (const keys of [['a'], ['a', 'b'], ['a', 'b', 'c'], KEYS, [...KEYS, 'f', 'g', 'h']]) {
			const ended = new Map<string, number>();
			const active = new Map<string, number>();
			const begun = new Set<string>();
			sampled((seconds) => {
				const now = new Set(beatsAt(MOTION_POLICY, keys, seconds).beats.map((beat) => beat.key));
				for (const key of now) {
					if (!active.has(key)) {
						const last = ended.get(key);
						if (last !== undefined)
							expect(seconds - last, `${keys.length} glyphs`).toBeGreaterThanOrEqual(MOTION_POLICY.rest - 0.1);
						begun.add(key);
					}
					active.set(key, seconds);
				}
				for (const [key, last] of active)
					if (!now.has(key)) {
						ended.set(key, last);
						active.delete(key);
					}
			}, 400);
			expect([...begun].sort()).toEqual([...keys].sort());
		}
	});

	it('starts at rest, and says exactly how long to sleep until the next beat', () => {
		expect(beatsAt(MOTION_POLICY, KEYS, 0).beats).toEqual([]);
		let slept = 0;
		sampled((seconds) => {
			const { beats, wait } = beatsAt(MOTION_POLICY, KEYS, seconds);
			if (beats.length > 0) {
				expect(wait).toBe(0);
				return;
			}
			slept++;
			expect(wait).toBeGreaterThan(0);
			expect(beatsAt(MOTION_POLICY, KEYS, seconds + wait + 0.001).beats.length).toBeGreaterThan(0);
			if (wait > 0.002) expect(beatsAt(MOTION_POLICY, KEYS, seconds + wait - 0.001).beats).toEqual([]);
		});
		// The stage rests for a real share of the time: that is the point of the policy.
		expect(slept).toBeGreaterThan(240 / 0.05 / 4);
	});

	it('runs a beat from 0 to 1 over the stated time', () => {
		const starts: number[] = [];
		sampled((seconds) => {
			for (const beat of beatsAt(policy({ most: 1 }), ['a'], seconds).beats) {
				expect(beat.progress).toBeGreaterThanOrEqual(0);
				expect(beat.progress).toBeLessThan(1);
				expect(beat.seconds).toBeCloseTo((beat.progress ?? 0) * MOTION_POLICY.active, 9);
				starts.push(beat.count);
			}
		}, 60);
		expect(new Set(starts).size).toBeGreaterThan(2);
	});
});

describe('attention', () => {
	const attended = { key: 'c', since: 2 };

	it('shows what the attended glyph does, under intermittent and attention timing alike', () => {
		for (const timing of ['intermittent', 'attention'] as const) {
			const beat = beatsAt(policy({ timing }), KEYS, 3.5, attended).beats.find((candidate) => candidate.key === 'c');
			expect(beat).toMatchObject({ attended: true, seconds: 1.5 });
			expect(beat?.progress).toBeUndefined();
		}
	});

	it('moves nothing else under attention timing, and nothing at all without functional motion', () => {
		expect(beatsAt(policy({ timing: 'attention' }), KEYS, 30).beats).toEqual([]);
		expect(beatsAt(policy({ timing: 'attention' }), KEYS, 30, attended).beats).toHaveLength(1);
		expect(beatsAt(policy({ timing: 'attention', functional: false }), KEYS, 30, attended).beats).toEqual([]);
	});

	it('does not turn the glyph the reader is pointing at', () => {
		expect(swayIn({ key: 'c', seconds: 1.5, count: 0, attended: true }, MOTION_POLICY)).toBe(0);
	});
});

describe('the phase of a feature in a beat', () => {
	const beat = (progress: number, more: Partial<MotionBeat> = {}): MotionBeat => ({
		key: 'a',
		seconds: progress * MOTION_POLICY.active,
		progress,
		count: 0,
		...more,
	});

	it('begins and ends a beat at rest, having run whole cycles', () => {
		expect(phaseIn(beat(0), MOTION_POLICY, stream)).toBe(0);
		expect(Number.isInteger(phaseIn(beat(1), MOTION_POLICY, stream))).toBe(true);
		expect(phaseIn(beat(1), MOTION_POLICY, stream)).toBeGreaterThanOrEqual(1);
		// A fan's picture repeats four times a turn, so it may stop on any quarter.
		expect(Number.isInteger(phaseIn(beat(1), MOTION_POLICY, fan) * 4)).toBe(true);
	});

	it('only ever goes forward within a beat, and backwards under a negative pace', () => {
		let last = -1;
		for (let progress = 0; progress <= 1; progress += 0.02) {
			const phase = phaseIn(beat(progress), MOTION_POLICY, fan);
			expect(phase).toBeGreaterThanOrEqual(last);
			last = phase;
		}
		const reversed = policy({ pace: { ...MOTION_POLICY.pace, flow: -1 } });
		expect(phaseIn(beat(0.5), reversed, stream)).toBe(-phaseIn(beat(0.5), MOTION_POLICY, stream));
	});

	it('follows the clock under continuous timing, at the stated period and the policy pace', () => {
		const running: MotionBeat = { key: 'a', seconds: 3.6, count: 0 };
		expect(phaseIn(running, MOTION_POLICY, fan)).toBeCloseTo(1.5, 9);
		expect(phaseIn(running, policy({ pace: { ...MOTION_POLICY.pace, rotate: 2 } }), fan)).toBeCloseTo(3, 9);
		expect(phaseIn(running, policy({ pace: { ...MOTION_POLICY.pace, rotate: 0 } }), fan)).toBe(0);
	});

	it('comes to the nearest rest when it settles early', () => {
		const running: MotionBeat = { key: 'a', seconds: 1.5, count: 0 };
		const free = phaseIn(running, MOTION_POLICY, fan);
		const settled = phaseIn({ ...running, settling: 1 }, MOTION_POLICY, fan);
		expect(Number.isInteger(settled * 4)).toBe(true);
		expect(Math.abs(settled - free)).toBeLessThanOrEqual(0.125 + 1e-9);
		const halfway = phaseIn({ ...running, settling: 0.5 }, MOTION_POLICY, fan);
		expect(Math.abs(halfway - free)).toBeLessThan(Math.abs(settled - free) + 1e-9);
	});
});

describe('the turn of a glyph in a beat', () => {
	const beat = (progress: number, count = 0): MotionBeat => ({ key: 'a', seconds: 0, progress, count });
	const limit = (MOTION_POLICY.amplitude * Math.PI) / 180;

	it('begins and ends at the canonical view and stays within the amplitude', () => {
		for (const glance of [true, false]) {
			const swaying = policy({ glance });
			expect(swayIn(beat(0), swaying)).toBeCloseTo(0, 12);
			expect(swayIn(beat(1), swaying)).toBeCloseTo(0, 12);
			for (let progress = 0; progress <= 1; progress += 0.02)
				expect(Math.abs(swayIn(beat(progress), swaying))).toBeLessThanOrEqual(limit + 1e-12);
		}
	});

	it('glances to one side, and to the other the next time', () => {
		expect(swayIn(beat(0.5, 0), MOTION_POLICY)).toBeCloseTo(limit, 9);
		expect(swayIn(beat(0.5, 1), MOTION_POLICY)).toBeCloseTo(-limit, 9);
		for (let progress = 0.02; progress < 1; progress += 0.02)
			expect(swayIn(beat(progress, 0), MOTION_POLICY)).toBeGreaterThan(0);
	});

	it('is nothing without ambient motion, and returns to nothing as it settles', () => {
		expect(swayIn(beat(0.5), policy({ ambient: false }))).toBe(0);
		expect(swayIn({ ...beat(0.5), settling: 1 }, MOTION_POLICY)).toBeCloseTo(0, 12);
	});
});

describe('a layout in motion', () => {
	const unit: GlyphDefinition = {
		id: 'unit',
		level: 'G2',
		intent: 'a housing with a fan',
		features: [
			feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.2], [0, 0, 0], 'casing')]),
			feature(
				'fan',
				'fan',
				[
					cylinder('hub', 'z', 0.06, 0.02, [0, 0, 0.11], 'casing'),
					prism(
						'blade',
						'z',
						[
							[-1, -1],
							[1, -1],
							[1, 1],
							[-1, 1],
						],
						[0.08, 0.04, 0.01],
						[0.08, 0, 0.105],
						'casing',
					),
				],
				{ motion: fan },
			),
		],
	};
	const crate: GlyphDefinition = {
		id: 'crate',
		level: 'G1',
		intent: 'a box that does nothing',
		features: [feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')])],
	};
	const library = glyphLibrary([unit, crate]);
	const layout: GlyphLayout = {
		items: [
			{ key: 'unit', pose: poseOf(library, 'unit'), slot: { origin: [1, 0, -1], scale: 1 } },
			{ key: 'crate', pose: poseOf(library, 'crate'), slot: { origin: [-1, 0, 1], scale: 1 } },
		],
	};
	const moving: MotionBeat = { key: 'unit', seconds: 1, progress: 0.4, count: 0 };

	it('is the layout itself at rest, and leaves every glyph without a beat untouched', () => {
		expect(layoutInMotion(layout, [], MOTION_POLICY)).toBe(layout);
		const moved = layoutInMotion(layout, [moving], MOTION_POLICY);
		expect(moved.items[1]).toBe(layout.items[1]);
		expect(moved.items[0].pose).not.toBe(layout.items[0].pose);
		expect(moved.items[0].yaw).toBeGreaterThan(0);
	});

	it('turns a glyph about its own place on the stage, so the control laid over it stays on it', () => {
		const pose = layoutPose(layoutInMotion(layout, [moving], MOTION_POLICY));
		const turned = pose.solids.filter((solid) => solid.yaw);
		expect(turned.map((solid) => solid.key)).toEqual(['unit|housing/shell', 'unit|fan/hub', 'unit|fan/blade']);
		expect(turned[0].yaw?.about).toEqual([1, -1]);
	});

	it('keeps ambient and functional motion apart: either can be off', () => {
		const still = layoutInMotion(layout, [moving], policy({ functional: false }));
		expect(still.items[0].pose).toBe(layout.items[0].pose);
		expect(still.items[0].yaw).toBeGreaterThan(0);
		const working = layoutInMotion(layout, [moving], policy({ ambient: false }));
		expect(working.items[0].yaw).toBeUndefined();
		expect(working.items[0].pose).not.toBe(layout.items[0].pose);
	});

	it('knows which glyphs have anything to show', () => {
		const [fanned, plain] = layout.items.map((item) => item.pose);
		expect(movesUnder(plain, MOTION_POLICY)).toBe(true);
		expect(movesUnder(plain, policy({ ambient: false }))).toBe(false);
		expect(movesUnder(fanned, policy({ ambient: false }))).toBe(true);
		expect(movesUnder(fanned, policy({ ambient: false, functional: false }))).toBe(false);
	});
});

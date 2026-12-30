import { expect, test } from 'bun:test';
import { isQuiet, measureSound, passage, withoutQuietEnds } from './sound-measures.ts';

const SECOND = 48_000;
const tone = (seconds: number, height: number) =>
	Int16Array.from({ length: seconds * SECOND }, (_, index) => height * Math.sin((2 * Math.PI * 440 * index) / SECOND));

test('measures loudness, and a quiet stretch only between two audible parts', () => {
	const recording = new Int16Array(6 * SECOND);
	recording.set(tone(1, 16_384), SECOND);
	recording.set(tone(1, 16_384), 4 * SECOND);
	const measured = measureSound(recording);
	expect(measured.seconds).toBe(6);
	expect(measured.longestGapSeconds).toBeCloseTo(2, 1);
	expect(measured.loudnessDb).toBeCloseTo(-9, 0);
	expect(measured.clipped).toBe(0);
});

test('counts samples held at full scale as clipped, a single peak not', () => {
	const peak = new Int16Array(100);
	peak[50] = 32_767;
	expect(measureSound(peak).clipped).toBe(0);
	expect(measureSound(peak.fill(32_767, 40, 51)).clipped).toBe(0.11);
});

test('tells silence from sound', () => {
	expect(isQuiet(new Int16Array(SECOND))).toBe(true);
	expect(isQuiet(tone(1, 3_000))).toBe(false);
	expect(isQuiet(passage(tone(1, 3_000), 2_000, 3_000))).toBe(true);
});

test('drops the silence at both ends and keeps the one between', () => {
	const recording = new Int16Array(9 * SECOND);
	recording.set(tone(1, 16_384), 3 * SECOND);
	recording.set(tone(1, 16_384), 5 * SECOND);
	expect(withoutQuietEnds(recording).length / SECOND).toBeCloseTo(3.4, 1);
	expect(withoutQuietEnds(new Int16Array(SECOND)).length).toBe(SECOND);
});

import { describe, expect, it } from 'vitest';
import { box, feature, glyphLibrary } from './glyph-definition.ts';
import {
	chapterAt,
	chapterCount,
	clampProgress,
	moveShare,
	NARRATIVE_HOLD,
	type NarrativeStation,
	narrativePose,
	narrativeProgress,
} from './glyph-narrative.ts';
import { type GlyphPose, poseOf } from './glyph-pose.ts';
import { blendPoses } from './glyph-transition.ts';

// Narrative progress is a state, not a clock: the same number always gives the same picture,
// chapters are exact rest poses, and an interlude is only something the picture goes through.

const at = (x: number) => [feature('block', 'block', [box('b', [0.1, 0.1, 0.1], [x, 0, 0], 'casing')])];
const library = glyphLibrary([
	{ id: 'one', level: 'G1', intent: 'left', features: at(-0.3) },
	{ id: 'via', level: 'G1', intent: 'middle', features: at(0) },
	{ id: 'two', level: 'G1', intent: 'right', features: at(0.3) },
	{ id: 'three', level: 'G1', intent: 'right again', features: at(0.4) },
]);
const pose = (id: string) => poseOf(library, id);
const path: NarrativeStation[] = [
	{ pose: pose('one') },
	{ pose: pose('via'), interlude: true },
	{ pose: pose('two') },
	{ pose: pose('three') },
];
const xOf = (shown: GlyphPose) => shown.solids[0].at[0];

describe('narrative progress from the page', () => {
	it('is 0 before the first chapter, the last chapter past the end, and the share of the way between', () => {
		const anchors = [100, 300, 700];
		expect(narrativeProgress(anchors, 0)).toBe(0);
		expect(narrativeProgress(anchors, 100)).toBe(0);
		expect(narrativeProgress(anchors, 200)).toBe(0.5);
		expect(narrativeProgress(anchors, 300)).toBe(1);
		expect(narrativeProgress(anchors, 600)).toBe(1.75);
		expect(narrativeProgress(anchors, 5000)).toBe(2);
		expect(narrativeProgress([], 50)).toBe(0);
	});

	it('clamps to the chapters there are and names the nearest one', () => {
		expect(clampProgress(-3, 3)).toBe(0);
		expect(clampProgress(9, 3)).toBe(2);
		expect(clampProgress(Number.NaN, 3)).toBe(0);
		expect(chapterAt(1.49, 3)).toBe(1);
		expect(chapterAt(1.5, 3)).toBe(2);
	});
});

describe('the pose at a progress', () => {
	it('counts chapters, not interludes', () => {
		expect(chapterCount(path)).toBe(3);
	});

	it('is exactly a chapter rest pose while that chapter holds still', () => {
		for (const progress of [0, NARRATIVE_HOLD / 4, NARRATIVE_HOLD / 2])
			expect(narrativePose(path, progress)).toBe(path[0].pose);
		for (const progress of [1 - NARRATIVE_HOLD / 2, 1, 1 + NARRATIVE_HOLD / 2])
			expect(narrativePose(path, progress)).toBe(path[2].pose);
		expect(narrativePose(path, 2)).toBe(path[3].pose);
		expect(narrativePose(path, 7)).toBe(path[3].pose);
	});

	it('goes through an interlude on the way, at the middle of the move', () => {
		expect(moveShare(0.5)).toBeCloseTo(0.5);
		expect(xOf(narrativePose(path, 0.5))).toBeCloseTo(0);
		// Before the middle it is on the first stretch, after it on the second.
		expect(xOf(narrativePose(path, 0.4))).toBeLessThan(0);
		expect(xOf(narrativePose(path, 0.6))).toBeGreaterThan(0);
	});

	it('is the same whether reached slowly, by a jump, or backwards', () => {
		const forward = [0, 0.25, 0.5, 0.75, 1, 1.5, 2].map((progress) => narrativePose(path, progress));
		const backward = [2, 1.5, 1, 0.75, 0.5, 0.25, 0].map((progress) => narrativePose(path, progress)).reverse();
		expect(backward).toEqual(forward);
		expect(narrativePose(path, 0.75)).toEqual(narrativePose(path, 0.75));
	});

	it('moves without a jump: nearby progress gives nearby pictures', () => {
		let previous = xOf(narrativePose(path, 0));
		for (let step = 1; step <= 200; step++) {
			const x = xOf(narrativePose(path, step / 100));
			expect(Math.abs(x - previous)).toBeLessThan(0.03);
			previous = x;
		}
	});

	it('uses the transition every exhibit uses', () => {
		const share = moveShare(1.5);
		expect(narrativePose(path, 1.5)).toEqual(blendPoses(path[2].pose, path[3].pose, share));
	});

	it('draws nothing without chapters', () => {
		expect(narrativePose([], 1).solids).toEqual([]);
	});
});

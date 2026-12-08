/**
 * A spatial narrative: one picture that changes as the reader moves through chapters, with
 * **narrative progress** as the state. The core of the pattern Scroll-Driven Spatial
 * Transformation (`docs/blueprint/3d/scroll-driven-spatial-transformation.md`). Progress is a number from 0 to `chapters − 1`: a whole
 * number is a chapter at rest, anything between is a frame of the move from one chapter's pose
 * to the next. Where the number comes from (the scroll position, a chapter link, a key) is the
 * page's business; what it shows is a pure function of it here.
 *
 * This is a state source, not an animation engine: no clock, no easing over time, nothing
 * remembered between calls. The same progress always gives the same pose, so a jump, a reversal
 * or a reload lands on exactly the picture a slow scroll would have shown there. The move itself
 * is `blendPoses`, the transition every other exhibit uses.
 *
 * A move may pass through **interludes**: poses that are not chapters, only places the picture goes
 * through on the way (the stones spread before the relationships appear between them). An interlude
 * is one more pose of the same family, so a move through it is still two blends, and solids that
 * would otherwise pass through each other wait their turn.
 */
import type { GlyphPose } from './glyph-pose.ts';
import { blendPoses } from './glyph-transition.ts';

/** One pose on the narrative's path: a chapter the reader stops at, or an interlude on the way. */
export interface NarrativeStation {
	pose: GlyphPose;
	/** Set for an interlude: the picture goes through it between two chapters and never rests there. */
	interlude?: true;
}

/**
 * The share of the way between two chapters each one holds still, half on either side of it.
 * A chapter's picture stays at rest while its text is read and moves only between chapters.
 */
export const NARRATIVE_HOLD = 0.4;

/** How many chapters a path has. */
export const chapterCount = (path: readonly NarrativeStation[]): number =>
	path.filter((station) => !station.interlude).length;

/** Progress clamped to the chapters there are. */
export const clampProgress = (progress: number, chapters: number): number =>
	Number.isFinite(progress) ? Math.min(Math.max(progress, 0), Math.max(chapters - 1, 0)) : 0;

/**
 * The chapter whose picture progress is nearest: the one the narrative is "at". Reduced motion
 * shows exactly this chapter's rest pose, so the picture changes once per chapter.
 */
export const chapterAt = (progress: number, chapters: number): number => Math.round(clampProgress(progress, chapters));

/**
 * Narrative progress from where the chapters are: `anchors` are each chapter's reading point (its
 * middle, say) and `line` the reading line, in one coordinate (pixels from the top of the
 * viewport). Before the first anchor it is 0, past the last it is the last chapter, and between
 * two anchors it is the share of the way from one to the next.
 */
export function narrativeProgress(anchors: readonly number[], line: number): number {
	if (anchors.length === 0) return 0;
	if (line <= anchors[0]) return 0;
	for (let index = 0; index < anchors.length - 1; index++) {
		const [from, to] = [anchors[index], anchors[index + 1]];
		if (line < to) return to > from ? index + (line - from) / (to - from) : index + 1;
	}
	return anchors.length - 1;
}

/**
 * How far the move from chapter `⌊progress⌋` to the next one has come, 0 to 1. It stays 0 while
 * the first chapter holds still, eases through the stretch between, and is 1 once the next holds.
 */
export function moveShare(progress: number, hold = NARRATIVE_HOLD): number {
	const share = progress - Math.floor(progress);
	const local = Math.min(1, Math.max(0, (share - hold / 2) / (1 - hold)));
	// Smoothstep, as `stage` in glyph-transition.ts eases an unfold: still at both ends.
	return local * local * (3 - 2 * local);
}

/**
 * The pose at `progress`: a chapter's rest pose exactly while it holds still, and between two
 * chapters a point on the path from one to the next, through any interludes between them, each
 * stretch of the path taking an equal share of the move.
 */
export function narrativePose(path: readonly NarrativeStation[], progress: number, hold = NARRATIVE_HOLD): GlyphPose {
	const chapters = path.flatMap((station, index) => (station.interlude ? [] : [index]));
	if (chapters.length === 0) return { solids: [] };
	const at = clampProgress(progress, chapters.length);
	const from = Math.floor(at);
	if (from >= chapters.length - 1) return path[chapters[chapters.length - 1]].pose;
	const share = moveShare(at, hold);
	const [start, end] = [chapters[from], chapters[from + 1]];
	if (share <= 0) return path[start].pose;
	if (share >= 1) return path[end].pose;
	const along = start + share * (end - start);
	const before = Math.floor(along);
	return blendPoses(path[before].pose, path[before + 1].pose, along - before);
}

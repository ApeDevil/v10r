/**
 * From an explainer's picture to the pose on screen: which features move, which are held back
 * and which are moved apart, for a mode, an operating step and an element in focus. Pure: the
 * same explainer, pose and view always give the same pose, on either render backend.
 */
import { heldBack, movedApart } from '#lib/glyphs/glyph-emphasis.ts';
import { poseInMotion } from '#lib/glyphs/glyph-motion.ts';
import type { GlyphPose } from '#lib/glyphs/glyph-pose.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { ExplainerMode, TechnologyExplainer } from './technology-explainer.ts';

/** What of the explainer is on show at one moment. */
export interface ExplainerShown {
	mode: ExplainerMode;
	/** The operating step on show; the whole sequence at once when absent. */
	step?: string;
	/** The element the reader picked; it outranks the step's own elements. */
	element?: string;
	/** Seconds the picture has been at work. Zero is the still picture. */
	elapsed: number;
	/** How far the elements have moved apart, 0–1; where the mode itself rests when absent. */
	spread?: number;
}

/** The share of its presence an enclosure keeps once it is see-through. */
export const ENCLOSURE_SHARE = 0.14;
/** The share of its presence whatever is out of focus keeps: still there, clearly not the point. */
export const OUT_OF_FOCUS_SHARE = 0.3;

/** The features in focus: the picked element's, else those of the step's elements; none means all. */
export function focusOf(explainer: TechnologyExplainer, shown: Pick<ExplainerShown, 'step' | 'element'>): Set<string> {
	const step = explainer.steps.find((candidate) => candidate.id === shown.step);
	const ids = shown.element ? [shown.element] : (step?.elements ?? []);
	const features = explainer.elements
		.filter((element) => ids.includes(element.id))
		.flatMap((element) => element.features);
	// A step's motion belongs to what the step shows, whichever element draws it.
	return new Set(shown.element ? features : [...features, ...(step?.moving ?? [])]);
}

/** The features at work: the step's, or every moving feature while the whole sequence is on show. */
export function movingOf(explainer: TechnologyExplainer, pose: GlyphPose, step?: string): Set<string> {
	const stated = explainer.steps.find((candidate) => candidate.id === step);
	return new Set(stated ? stated.moving : (pose.motions ?? []).map((motion) => motion.feature));
}

export function explainerPose(explainer: TechnologyExplainer, pose: GlyphPose, shown: ExplainerShown): GlyphPose {
	const enclosure = new Set(explainer.picture.enclosure ?? []);
	const moving = movingOf(explainer, pose, shown.step);
	const atWork =
		shown.elapsed === 0
			? pose
			: poseInMotion(pose, (motion, feature) => (moving.has(feature) ? shown.elapsed / motion.period : 0));
	const opened = shown.mode !== 'assembled' && enclosure.size > 0;
	const cuttable = new Set(explainer.picture.cut ?? []);
	const sectioned = shown.mode === 'sectioned';
	const focus = focusOf(explainer, shown);
	const spread = shown.spread ?? (shown.mode === 'exploded' ? 1 : 0);
	const offsets = new Map<string, Vec3>();
	if (spread > 0)
		for (const element of explainer.elements)
			if (element.apart)
				for (const feature of element.features)
					offsets.set(feature, element.apart.map((value) => value * spread) as Vec3);
	const apart = movedApart(atWork, (solid) => offsets.get(solid.feature));
	return heldBack(apart, (solid) => {
		// A section is authored inside what it cuts through: shown in place of it, and only then.
		if (solid.inside !== undefined && cuttable.has(solid.inside) && !sectioned) return 0;
		if (sectioned && cuttable.has(solid.feature)) return 0;
		// An enclosure the reader picked is shown as what it is: closed.
		if (enclosure.has(solid.feature)) return opened && !focus.has(solid.feature) ? ENCLOSURE_SHARE : 1;
		// Closed, the enclosure hides what is inside it: nothing of it is drawn at all.
		if (!opened && solid.inside !== undefined && enclosure.has(solid.inside)) return 0;
		return focus.size === 0 || focus.has(solid.feature) ? 1 : OUT_OF_FOCUS_SHARE;
	});
}

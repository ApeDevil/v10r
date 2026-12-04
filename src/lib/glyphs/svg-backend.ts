/**
 * The SVG render backend: a pose becomes path data. It runs on the server for the first paint
 * and in the browser for every transition frame, and it never needs Three.js.
 *
 * It returns data, not markup: a component writes the `<path>` elements, so colour stays a
 * design token (`tone`) dimmed by `light`, and nothing is injected as HTML.
 */
import type { GlyphTone } from './glyph-definition.ts';
import { facesOf } from './glyph-faces.ts';
import { type FaceAppearance, faceAppearance, GLYPH_LOOK, type GlyphLook } from './glyph-look.ts';
import type { GlyphPose } from './glyph-pose.ts';
import { facesCamera, GLYPH_FRAME, paintOrder, projectPoint } from './isometric-projection.ts';

/** Picture units per cell unit: one decimal of these is finer than a pixel at every preview size. */
export const SVG_UNITS = 100;

export interface GlyphSvgPath extends FaceAppearance {
	d: string;
	tone: GlyphTone;
	/** Mid-transition only: the tone being left and the whole percent of it remaining. */
	leaving?: { tone: GlyphTone; percent: number };
	/** The feature the faces belong to, for tests and for pointing at "the fan". */
	feature: string;
}

const coordinate = (value: number): string => String(Math.round(value * SVG_UNITS * 10) / 10);

/** Paths in paint order. Faces of one solid that share a brightness share a path. */
export function svgPaths(pose: GlyphPose, look: GlyphLook = GLYPH_LOOK): GlyphSvgPath[] {
	const bySolid = new Map<number, Map<number, string>>();
	const shown = new Map<number, FaceAppearance>();
	for (const face of facesOf(pose)) {
		if (!facesCamera(face.normal)) continue;
		const appearance = faceAppearance(face, look);
		if (appearance.opacity <= 0) continue;
		const light = appearance.light;
		shown.set(face.solid, appearance);
		const outline = `M${face.points.map((point) => projectPoint(point).map(coordinate).join(' ')).join('L')}Z`;
		const paths = bySolid.get(face.solid) ?? new Map<number, string>();
		paths.set(light, (paths.get(light) ?? '') + outline);
		bySolid.set(face.solid, paths);
	}
	return paintOrder(pose).order.flatMap((index) => {
		const solid = pose.solids[index];
		return [...(bySolid.get(index) ?? [])].map(([light, d]) => ({
			d,
			tone: solid.tone,
			light,
			wash: shown.get(index)?.wash ?? 0,
			opacity: shown.get(index)?.opacity ?? 1,
			feature: solid.feature,
			...(solid.leaving && solid.leaving.share > 0 && solid.leaving.tone !== solid.tone
				? { leaving: { tone: solid.leaving.tone, percent: Math.round(solid.leaving.share * 100) } }
				: {}),
		}));
	});
}

/**
 * A path's fill as CSS, given how a tone, the shade and the surface behind are named there: the
 * tone dimmed by `light`, then washed. Stated once so the component that draws and the code that
 * measures what it draws cannot differ.
 */
export function svgFill(path: GlyphSvgPath, token: (tone: GlyphTone) => string, shade: string, wash: string): string {
	const tone = path.leaving
		? `color-mix(in srgb, ${token(path.leaving.tone)} ${path.leaving.percent}%, ${token(path.tone)})`
		: token(path.tone);
	const lit = path.light === 100 ? tone : `color-mix(in srgb, ${tone} ${path.light}%, ${shade})`;
	return path.wash === 0 ? lit : `color-mix(in srgb, ${wash} ${path.wash}%, ${lit})`;
}

/** The `viewBox` every single glyph is drawn in: the shared frame, so glyphs keep one scale. */
export const GLYPH_VIEW_BOX = [-GLYPH_FRAME / 2, -GLYPH_FRAME / 2, GLYPH_FRAME, GLYPH_FRAME]
	.map((value) => value * SVG_UNITS)
	.join(' ');

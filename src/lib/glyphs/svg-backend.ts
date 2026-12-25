/**
 * The SVG render backend: a pose becomes path data. It runs on the server for the first paint
 * and in the browser for every transition frame, and it never needs Three.js.
 *
 * It returns data, not markup: a component writes the `<path>` elements, so colour stays a
 * design token (`tone`) dimmed by `light`, and nothing is injected as HTML.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { GlyphTone } from './glyph-definition.ts';
import { facesOf } from './glyph-faces.ts';
import { type FaceAppearance, faceAppearance, GLYPH_LOOK, type GlyphLook } from './glyph-look.ts';
import type { GlyphPose } from './glyph-pose.ts';
import { facesCamera, GLYPH_FRAME, paintOrder, pictureX, pictureY } from './isometric-projection.ts';

/** Picture units per cell unit: one decimal of these is finer than a pixel at every preview size. */
export const SVG_UNITS = 100;

export interface GlyphSvgPath extends FaceAppearance {
	/**
	 * Which path this is from frame to frame, wherever the paint order puts it: unique in a picture.
	 * An element kept for it keeps its colour too, which a browser is slow to change.
	 */
	key: string;
	d: string;
	tone: GlyphTone;
	/** A tone mixed in for good, and the whole percent of it (`GlyphSolid.tint`). */
	tint?: { tone: GlyphTone; percent: number };
	/** Mid-transition only: the tone being left and the whole percent of it remaining. */
	leaving?: { tone: GlyphTone; percent: number };
	/** Set for a `detail` feature's faces: what a drawing too small for them hides. */
	detail?: true;
	/** The feature the faces belong to, for tests and for pointing at "the fan". */
	feature: string;
}

/** Tenths of a picture unit, whole: what every coordinate is rounded to before it is written. */
const tenths = (value: number): number => Math.round(value * SVG_UNITS * 10);

/** `tenths / 10` as text, without asking for the shortest decimal of a fraction: most of a frame's numbers have one. */
function decimal(tenths: number): string {
	const size = Math.abs(tenths);
	const rest = size % 10;
	const whole = (size - rest) / 10;
	return `${tenths < 0 ? '-' : ''}${whole}${rest === 0 ? '' : `.${rest}`}`;
}

/**
 * A closed outline as path data: the first point absolute, the rest as steps from the point
 * before. Steps are differences of the rounded points, so nothing drifts, and they are short
 * numbers that repeat, which is most of what a glyph's SVG weighs once compressed.
 */
function outlineOf(points: readonly Vec3[]): string {
	let x = tenths(pictureX(points[0]));
	let y = tenths(pictureY(points[0]));
	let d = `M${decimal(x)} ${decimal(y)}`;
	for (let index = 1; index < points.length; index++) {
		const nx = tenths(pictureX(points[index]));
		const ny = tenths(pictureY(points[index]));
		d += `l${decimal(nx - x)} ${decimal(ny - y)}`;
		x = nx;
		y = ny;
	}
	return `${d}z`;
}

/** Paths in paint order. Faces of one solid that share a brightness share a path. */
export function svgPaths(pose: GlyphPose, look: GlyphLook = GLYPH_LOOK): GlyphSvgPath[] {
	const bySolid: GlyphSvgPath[][] = pose.solids.map(() => []);
	// While a solid turns into another shape, the one leaving and the one arriving share a key.
	const drawn = new Map<string, number>();
	for (const face of facesOf(pose, facesCamera)) {
		const { light, wash, opacity } = faceAppearance(face, look);
		if (opacity <= 0) continue;
		const outline = outlineOf(face.points);
		const paths = bySolid[face.solid];
		const lit = paths.find((path) => path.light === light);
		if (lit) {
			lit.d += outline;
			continue;
		}
		const solid = pose.solids[face.solid];
		const place = drawn.get(solid.key) ?? 0;
		drawn.set(solid.key, place + 1);
		const path: GlyphSvgPath = {
			key: `${solid.key}#${place}`,
			d: outline,
			tone: solid.tone,
			light,
			wash,
			opacity,
			feature: solid.feature,
		};
		if (solid.detail) path.detail = true;
		if (solid.tint && solid.tint.share > 0)
			path.tint = { tone: solid.tint.tone, percent: Math.round(solid.tint.share * 100) };
		if (solid.leaving && solid.leaving.share > 0 && solid.leaving.tone !== solid.tone)
			path.leaving = { tone: solid.leaving.tone, percent: Math.round(solid.leaving.share * 100) };
		paths.push(path);
	}
	return paintOrder(pose).order.flatMap((index) => bySolid[index]);
}

/**
 * A path's fill as CSS, given how a tone, the shade and the surface behind are named there: the
 * tone dimmed by `light`, then washed. Stated once so the component that draws and the code that
 * measures what it draws cannot differ.
 */
export function svgFill(path: GlyphSvgPath, token: (tone: GlyphTone) => string, shade: string, wash: string): string {
	const own = path.tint
		? `color-mix(in srgb, ${token(path.tint.tone)} ${path.tint.percent}%, ${token(path.tone)})`
		: token(path.tone);
	const tone = path.leaving ? `color-mix(in srgb, ${token(path.leaving.tone)} ${path.leaving.percent}%, ${own})` : own;
	const lit = path.light === 100 ? tone : `color-mix(in srgb, ${tone} ${path.light}%, ${shade})`;
	return path.wash === 0 ? lit : `color-mix(in srgb, ${wash} ${path.wash}%, ${lit})`;
}

/** The `viewBox` every single glyph is drawn in: the shared frame, so glyphs keep one scale. */
export const GLYPH_VIEW_BOX = [-GLYPH_FRAME / 2, -GLYPH_FRAME / 2, GLYPH_FRAME, GLYPH_FRAME]
	.map((value) => value * SVG_UNITS)
	.join(' ');

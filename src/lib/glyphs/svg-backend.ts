/**
 * The SVG render backend: a pose becomes path data. It runs on the server for the first paint
 * and in the browser for every transition frame, and it never needs Three.js.
 *
 * It returns data, not markup: a component writes the `<path>` elements, so colour stays a
 * design token (`tone`) dimmed by `light`, and nothing is injected as HTML.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { GlyphTone } from './glyph-definition.ts';
import { addSolidFaces, type GlyphFace } from './glyph-faces.ts';
import { type FaceAppearance, faceAppearance, GLYPH_LOOK, type GlyphLook } from './glyph-look.ts';
import { type GlyphPose, type PoseSolid, solidBounds } from './glyph-pose.ts';
import { type PlacedGlyph, posedTogether, type StageSlot } from './glyph-transition.ts';
import {
	backToFront,
	endsBefore,
	facesCamera,
	GLYPH_FRAME,
	type PictureBox,
	paintOrder,
	pictureBox,
	picturesOverlap,
	pictureX,
	pictureY,
} from './isometric-projection.ts';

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

/** Ten-thousandths: across a whole glyph, finer than the tenths its paths are written in. */
const finely = (value: number): number => Math.round(value * 10_000) / 10_000;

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

/** One solid's paths. Faces that share a brightness share a path; keys count on from `place`. */
function solidPaths(solid: PoseSolid, look: GlyphLook, place: number): GlyphSvgPath[] {
	const paths: GlyphSvgPath[] = [];
	const faces: GlyphFace[] = [];
	addSolidFaces(faces, solid, 0, facesCamera);
	for (const face of faces) {
		const { light, wash, opacity } = faceAppearance(face, look);
		if (opacity <= 0) continue;
		const outline = outlineOf(face.points);
		const lit = paths.find((path) => path.light === light);
		if (lit) {
			lit.d += outline;
			continue;
		}
		const path: GlyphSvgPath = {
			key: `${solid.key}#${place + paths.length}`,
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
	return paths;
}

/**
 * Paths in paint order, for a picture drawn again and again: a solid that is the same object as in
 * the picture before gives the same path objects, so whoever draws them knows what to leave alone.
 */
export function svgPicture(): (pose: GlyphPose, look?: GlyphLook) => GlyphSvgPath[] {
	let drawn = new Map<PoseSolid, { place: number; paths: GlyphSvgPath[] }>();
	let drawnLook: GlyphLook | undefined;
	return (pose, look = GLYPH_LOOK) => {
		const before = look === drawnLook ? drawn : undefined;
		drawn = new Map();
		drawnLook = look;
		// While a solid turns into another shape, the one leaving and the one arriving share a key.
		const places = new Map<string, number>();
		const bySolid = pose.solids.map((solid) => {
			const place = places.get(solid.key) ?? 0;
			const known = before?.get(solid);
			const paths = known?.place === place ? known.paths : solidPaths(solid, look, place);
			places.set(solid.key, place + paths.length);
			drawn.set(solid, { place, paths });
			return paths;
		});
		return paintOrder(pose).order.flatMap((index) => bySolid[index]);
	};
}

/** The paths of one picture, in paint order. */
export const svgPaths = (pose: GlyphPose, look?: GlyphLook): GlyphSvgPath[] => svgPicture()(pose, look);

/** The square of the picture a placed glyph stays within. */
function frameOf({ slot: { origin, scale } }: PlacedGlyph): PictureBox {
	const [x, y, half] = [pictureX(origin), pictureY(origin), (GLYPH_FRAME / 2) * scale];
	return [x - half, y - half, x + half, y + half];
}

/**
 * The glyphs of a stage back to front, each whole. Two on one layer that pass each other stand as
 * most of their solids do; there the one-pose picture would let their parts reach through each other.
 */
export function glyphsBackToFront(glyphs: readonly PlacedGlyph[]): PlacedGlyph[] {
	const frames = glyphs.map(frameOf);
	const behind: number[][] = glyphs.map(() => []);
	for (let a = 0; a < glyphs.length; a++)
		for (let b = a + 1; b < glyphs.length; b++) {
			if (!picturesOverlap(frames[a], frames[b])) continue;
			const aBehind = glyphs[b].layer - glyphs[a].layer || solidsBehind(glyphs[a], glyphs[b]);
			if (aBehind >= 0) behind[b].push(a);
			else behind[a].push(b);
		}
	return backToFront(behind).map((index) => glyphs[index]);
}

/** How many more overlapping pairs of solids have `a` behind `b` than in front of it. */
function solidsBehind(a: PlacedGlyph, b: PlacedGlyph): number {
	const [as, bs] = [a, b].map((glyph) => posedTogether([glyph]).solids.map(solidBounds));
	const boxes = bs.map(pictureBox);
	let more = 0;
	for (const one of as) {
		const box = pictureBox(one);
		for (let index = 0; index < bs.length; index++)
			if (picturesOverlap(box, boxes[index]))
				more += Number(endsBefore(one, bs[index])) - Number(endsBefore(bs[index], one));
	}
	return more;
}

/** Where a glyph of a stage goes in the picture, as the `transform` of the group its paths are in. */
export const svgPlacement = ({ origin, scale }: StageSlot): string =>
	`translate(${finely(pictureX(origin) * SVG_UNITS)} ${finely(pictureY(origin) * SVG_UNITS)}) scale(${finely(scale)})`;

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

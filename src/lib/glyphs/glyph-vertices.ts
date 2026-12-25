/**
 * A pose as flat vertex arrays: what a GPU render backend uploads. Every solid of every glyph on
 * a stage lands in one pair of arrays, so the whole stage is one buffer. Colours are final
 * (tone, light, wash and opacity already applied), so the backend needs no lights and shows
 * exactly what the SVG backend states.
 *
 * Solid triangles come first, see-through ones after them from back to front: a backend draws
 * the first range writing depth and the second without, which is two draw calls for the stage
 * and one when nothing is see-through.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { GlyphTone } from './glyph-definition.ts';
import { facesOf, type GlyphFace } from './glyph-faces.ts';
import { type FaceAppearance, faceAppearance, GLYPH_LOOK, type GlyphLook } from './glyph-look.ts';
import type { GlyphPose } from './glyph-pose.ts';
import { faceColor } from './glyph-shading.ts';
import { paintOrder } from './isometric-projection.ts';

export interface GlyphVertices {
	/** Three numbers per vertex, three vertices per triangle, no index. Only the first `triangles * 9` are meaningful. */
	positions: Float32Array;
	/** Channels 0–1, sRGB unless encoded otherwise, and opacity 0–1: four numbers per vertex. */
	colors: Float32Array;
	triangles: number;
	/** How many of them, from the start, are solid. */
	solidTriangles: number;
}

/** The colours a backend resolved from design tokens. */
export interface GlyphPalette {
	tones: Record<GlyphTone, Vec3>;
	shade: Vec3;
	/** The surface the glyphs stand on. */
	wash: Vec3;
}

const mix = (a: Vec3, b: Vec3, share: number): Vec3 => [
	a[0] + (b[0] - a[0]) * share,
	a[1] + (b[1] - a[1]) * share,
	a[2] + (b[2] - a[2]) * share,
];

/**
 * Writes the pose into `reuse` when its arrays are large enough, so a transition uploads into
 * the buffers it already has instead of allocating a pair per frame. Too small, and a larger
 * pair is returned (with room to spare): the caller keeps whatever comes back. `encode` turns
 * a face's sRGB colour into what the backend stores, once per face and not once per vertex.
 */
export function glyphVertices(
	pose: GlyphPose,
	palette: GlyphPalette,
	look: GlyphLook = GLYPH_LOOK,
	reuse?: GlyphVertices,
	encode: (color: Vec3) => Vec3 = (color) => color,
): GlyphVertices {
	const solid: [GlyphFace, FaceAppearance][] = [];
	const through = new Map<number, [GlyphFace, FaceAppearance][]>();
	let corners = 0;
	for (const face of facesOf(pose)) {
		const appearance = faceAppearance(face, look);
		if (appearance.opacity <= 0) continue;
		corners += face.points.length - 2;
		if (appearance.opacity >= 1) solid.push([face, appearance]);
		else {
			const seen = through.get(face.solid);
			if (seen) seen.push([face, appearance]);
			else through.set(face.solid, [[face, appearance]]);
		}
	}
	// Only the see-through solids need an order; the depth buffer orders the rest.
	const indices = [...through.keys()];
	const ordered = paintOrder({ solids: indices.map((index) => pose.solids[index]) }).order.flatMap(
		(at) => through.get(indices[at]) ?? [],
	);

	const needed = corners * 9;
	const fits = reuse !== undefined && reuse.positions.length >= needed;
	const positions = fits ? reuse.positions : new Float32Array(Math.ceil(needed * 1.5));
	const colors = fits ? reuse.colors : new Float32Array(Math.ceil((needed / 3) * 4 * 1.5));
	let vertex = 0;
	let solidTriangles = 0;
	const corner = (point: Vec3, color: Vec3, opacity: number) => {
		const [at, tint] = [vertex * 3, vertex * 4];
		positions[at] = point[0];
		positions[at + 1] = point[1];
		positions[at + 2] = point[2];
		colors[tint] = color[0];
		colors[tint + 1] = color[1];
		colors[tint + 2] = color[2];
		colors[tint + 3] = opacity;
		vertex++;
	};
	const write = ([face, appearance]: [GlyphFace, FaceAppearance]) => {
		const own = face.tint
			? mix(palette.tones[face.tone], palette.tones[face.tint.tone], face.tint.share)
			: palette.tones[face.tone];
		const tone = face.leaving ? mix(own, palette.tones[face.leaving.tone], face.leaving.share) : own;
		const color = encode(mix(faceColor(tone, palette.shade, appearance.light), palette.wash, appearance.wash / 100));
		for (let index = 1; index < face.points.length - 1; index++) {
			corner(face.points[0], color, appearance.opacity);
			corner(face.points[index], color, appearance.opacity);
			corner(face.points[index + 1], color, appearance.opacity);
		}
	};
	for (const entry of solid) write(entry);
	solidTriangles = vertex / 3;
	for (const entry of ordered) write(entry);
	return { positions, colors, triangles: vertex / 3, solidTriangles };
}

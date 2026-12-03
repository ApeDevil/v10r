/**
 * A pose as flat vertex arrays: what a GPU render backend uploads. Every solid of every glyph on
 * a stage lands in one pair of arrays, so the whole stage is one buffer and one draw call.
 * Colours are final (tone and light already mixed), so the backend needs no lights and shows
 * exactly the brightness the SVG backend states.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { GlyphTone } from './glyph-definition.ts';
import { facesOf, triangleCount } from './glyph-faces.ts';
import type { GlyphPose } from './glyph-pose.ts';
import { faceColor } from './glyph-shading.ts';

export interface GlyphVertices {
	/** Three numbers per vertex, three vertices per triangle, no index. Only the first `triangles * 9` are meaningful. */
	positions: Float32Array;
	/** sRGB channels 0–1, per vertex. */
	colors: Float32Array;
	triangles: number;
}

/**
 * Writes the pose into `reuse` when its arrays are large enough, so a transition uploads into
 * the buffers it already has instead of allocating a pair per frame. Too small, and a larger
 * pair is returned (with room to spare): the caller keeps whatever comes back.
 */
export function glyphVertices(
	pose: GlyphPose,
	tones: Record<GlyphTone, Vec3>,
	shade: Vec3,
	reuse?: GlyphVertices,
): GlyphVertices {
	const faces = facesOf(pose);
	const triangles = triangleCount(faces);
	const needed = triangles * 9;
	const fits = reuse !== undefined && reuse.positions.length >= needed;
	const positions = fits ? reuse.positions : new Float32Array(Math.ceil(needed * 1.5));
	const colors = fits ? reuse.colors : new Float32Array(Math.ceil(needed * 1.5));
	let offset = 0;
	for (const face of faces) {
		let color = faceColor(tones[face.tone], shade, face.light);
		if (face.leaving) {
			const left = faceColor(tones[face.leaving.tone], shade, face.light);
			const share = face.leaving.share;
			color = [
				color[0] + (left[0] - color[0]) * share,
				color[1] + (left[1] - color[1]) * share,
				color[2] + (left[2] - color[2]) * share,
			];
		}
		for (let index = 1; index < face.points.length - 1; index++) {
			for (const point of [face.points[0], face.points[index], face.points[index + 1]]) {
				positions.set(point, offset);
				colors.set(color, offset);
				offset += 3;
			}
		}
	}
	return { positions, colors, triangles };
}

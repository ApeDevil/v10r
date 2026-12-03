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
import { faceColor, faceLight } from './glyph-shading.ts';

export interface GlyphVertices {
	/** Three numbers per vertex, three vertices per triangle, no index. */
	positions: Float32Array;
	/** sRGB channels 0–1, per vertex. */
	colors: Float32Array;
	triangles: number;
}

export function glyphVertices(pose: GlyphPose, tones: Record<GlyphTone, Vec3>, shade: Vec3): GlyphVertices {
	const faces = facesOf(pose);
	const triangles = triangleCount(faces);
	const positions = new Float32Array(triangles * 9);
	const colors = new Float32Array(triangles * 9);
	let offset = 0;
	for (const face of faces) {
		const color = faceColor(tones[face.tone], shade, faceLight(face.normal));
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

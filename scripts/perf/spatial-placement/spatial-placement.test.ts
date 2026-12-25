import { describe, expect, it } from 'vitest';
import { GLYPH_TONES } from '#lib/glyphs/glyph-definition.ts';
import { type GlyphPalette, glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { unfoldPictures } from '../frame-bottleneck/unfold-pictures.ts';
import { SolidTables, TEXELS_PER_CORNER, TEXELS_PER_SOLID } from './face-texture.ts';
import { canvasPixels, canvasScale } from './picture-size.ts';
import { PICTURES } from './placements.ts';

const palette: GlyphPalette = {
	tones: Object.fromEntries(GLYPH_TONES.map((tone, index) => [tone, [index / 20, 0.5, 0.25]])) as GlyphPalette['tones'],
	shade: [0, 0, 0],
	wash: [1, 1, 1],
};
const pictureAt = unfoldPictures('slim', 360);
const moments = Array.from({ length: PICTURES + 1 }, (_, index) => index / PICTURES);

describe('faces worked out by the graphics path', () => {
	it('places the triangles of the kernel, in its order, at every moment of the unfold', () => {
		const tables = new SolidTables(palette);
		for (const t of moments) {
			const { pose } = pictureAt(t);
			const kernel = glyphVertices(pose, palette);
			const table = tables.of(pose);
			expect([table.triangles, table.solidTriangles]).toEqual([kernel.triangles, kernel.solidTriangles]);
			let furthest = 0;
			let palest = 0;
			for (let vertex = 0; vertex < table.triangles * 3; vertex++) {
				const solid = (table.stream[vertex] >>> 16) * TEXELS_PER_SOLID * 4;
				const corner = (table.stream[vertex] & 0xffff) * TEXELS_PER_CORNER * 4;
				for (let axis = 0; axis < 3; axis++) {
					const placed =
						tables.corners.data[corner + axis] * table.solids[solid + 4 + axis] + table.solids[solid + axis];
					furthest = Math.max(furthest, Math.abs(placed - kernel.positions[vertex * 3 + axis]));
				}
				palest = Math.max(palest, Math.abs(table.solids[solid + 13] - kernel.colors[vertex * 4 + 3]));
			}
			expect(furthest).toBeLessThan(1e-5);
			expect(palest).toBeLessThan(1e-6);
		}
	});

	it('states the order again only when it changed', () => {
		const tables = new SolidTables(palette);
		expect(tables.of(pictureAt(0).pose).streamChanged).toBe(true);
		expect(tables.of(pictureAt(0).pose).streamChanged).toBe(false);
	});
});

describe('canvas size', () => {
	it('follows the picture and stops at one and a half device pixels', () => {
		const picture = { pose: { solids: [] }, viewBox: '0 0 2 1', aspect: 2 };
		expect(canvasPixels(picture, canvasScale(360, 2.625, false))).toEqual([540, 270]);
		expect(canvasPixels(picture, canvasScale(360, 1, false))).toEqual([360, 180]);
		expect(canvasPixels(picture, canvasScale(360, 2, true))).toEqual([1, 1]);
	});
});

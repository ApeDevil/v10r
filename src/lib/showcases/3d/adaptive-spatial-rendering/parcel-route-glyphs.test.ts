import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { GLYPH_TRANSFER_BUDGET } from '#lib/glyphs/glyph-budget.ts';
import { GLYPH_TONES, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { facesOf, triangleCount } from '#lib/glyphs/glyph-faces.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import { blendPoses } from '#lib/glyphs/glyph-transition.ts';
import { validateGlyphs } from '#lib/glyphs/glyph-validation.ts';
import { glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { paintOrder } from '#lib/glyphs/isometric-projection.ts';
import { svgPaths } from '#lib/glyphs/svg-backend.ts';
import { glyphSvgMarkup } from '#lib/server/showcases/product-browser/index.ts';
import { PARCEL_ROUTE_GLYPHS, PARCEL_STEPS, parcelStepGlyph } from './parcel-route-glyphs.ts';

// The second exhibit of Adaptive Spatial Rendering: a process, not a product hierarchy, drawn by
// the unchanged kernel. These tests hold that it needs nothing the kernel does not already have.

const library = glyphLibrary(PARCEL_ROUTE_GLYPHS);
const gzipBytes = (text: string) => gzipSync(text, { level: 9 }).byteLength;
const poses = PARCEL_STEPS.map((step) => poseOf(library, parcelStepGlyph(step)));

describe('parcel route glyphs', () => {
	it('pass the same glyph validation as the product family, without a finding', () => {
		expect(validateGlyphs(PARCEL_ROUTE_GLYPHS)).toEqual([]);
	});

	it('stay inside the glyph transfer budget, definition and server-rendered SVG', () => {
		for (const definition of PARCEL_ROUTE_GLYPHS) {
			expect(gzipBytes(glyphSvgMarkup(poseOf(library, definition.id))), definition.id).toBeLessThanOrEqual(
				GLYPH_TRANSFER_BUDGET.svgBytes,
			);
			expect(gzipBytes(JSON.stringify(definition)), definition.id).toBeLessThanOrEqual(
				GLYPH_TRANSFER_BUDGET.definitionBytes,
			);
		}
	});

	it('have a full paint order at every step, so the SVG picture is exact at rest', () => {
		for (const pose of poses) expect(paintOrder(pose).unordered).toBe(0);
	});

	it('draw one face list in both backends: every feature in the SVG, every face in the vertex buffer', () => {
		const grey: [number, number, number] = [0.5, 0.5, 0.5];
		const palette = {
			tones: Object.fromEntries(GLYPH_TONES.map((tone) => [tone, grey])) as never,
			shade: grey,
			wash: grey,
		};
		for (const pose of poses) {
			const features = new Set(pose.solids.map((solid) => solid.key.split('/')[0]));
			expect(new Set(svgPaths(pose).map((path) => path.feature))).toEqual(features);
			expect(glyphVertices(pose, palette).triangles).toBe(triangleCount(facesOf(pose)));
		}
	});

	it('move the parcel between steps by blending two poses: it travels, the hall stays, nothing jumps', () => {
		const [inbound, scanned] = poses;
		const parcelAt = (t: number) => blendPoses(inbound, scanned, t).solids.find((solid) => solid.key === 'parcel/box');
		expect(parcelAt(0)?.at).toEqual(inbound.solids.find((solid) => solid.key === 'parcel/box')?.at);
		expect(parcelAt(1)?.at).toEqual(scanned.solids.find((solid) => solid.key === 'parcel/box')?.at);
		const middle = parcelAt(0.5)?.at ?? [0, 0, 0];
		expect(middle[0]).toBeCloseTo((-0.36 + -0.12) / 2);
		// Shared solids are never faded: only what one step has (the scan beam) has a presence.
		const faded = blendPoses(inbound, scanned, 0.5).solids.filter((solid) => solid.presence !== undefined);
		expect(faded.map((solid) => solid.key)).toEqual(['scan/beam']);
	});
});

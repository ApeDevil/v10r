import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { box, feature, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
import type { PlacedGlyph } from '#lib/glyphs/glyph-transition.ts';
import { GLYPH_VIEW_BOX } from '#lib/glyphs/svg-backend.ts';
import GlyphSvg from './GlyphSvg.svelte';

const pose = poseOf(
	glyphLibrary([
		{
			id: 'unit',
			level: 'G1',
			intent: 'a box',
			features: [feature('housing', 'housing', [box('shell', [0.4, 0.4, 0.4], [0, 0, 0], 'casing')])],
		},
	]),
	'unit',
);

describe('GlyphSvg', () => {
	it('states each colour as a fill attribute, so moving a shape does not make the browser compute it again', () => {
		const paths = render(GlyphSvg, { props: { pose, viewBox: GLYPH_VIEW_BOX } }).body.match(/<path[^>]*>/g) ?? [];
		expect(paths).toHaveLength(3);
		for (const path of paths) {
			expect(path).toMatch(/ fill="(var|color-mix)\(/);
			expect(path).not.toContain('style=');
		}
	});

	it('draws a stage glyph by glyph, each a group placed as a whole', () => {
		const glyphs: PlacedGlyph[] = [
			{ key: 'front', pose, slot: { origin: [0, 0, 0], scale: 1 }, layer: 1 },
			{ key: 'behind', pose, slot: { origin: [0.1, 0, -0.1], scale: 0.5 }, layer: 0 },
		];
		const { body } = render(GlyphSvg, { props: { pose: glyphs, viewBox: GLYPH_VIEW_BOX } });
		expect(body.match(/<g[^>]*>/g)).toEqual([
			'<g transform="translate(17.3205 0) scale(0.5)">',
			'<g transform="translate(0 0) scale(1)">',
		]);
		expect(body.match(/<path/g)).toHaveLength(6);
	});
});

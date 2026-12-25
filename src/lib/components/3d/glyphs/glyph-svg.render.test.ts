import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { box, feature, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { poseOf } from '#lib/glyphs/glyph-pose.ts';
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
});

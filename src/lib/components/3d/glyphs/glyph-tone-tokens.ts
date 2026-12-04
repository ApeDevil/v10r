/**
 * Which design token draws each glyph tone: the one place glyph roles meet `src/app.css`.
 * Both render backends read it, so a tone is the same colour as SVG and as WebGL.
 */
import type { GlyphTone } from '#lib/glyphs/glyph-definition.ts';

export const GLYPH_TONE_TOKENS: Record<GlyphTone, string> = {
	casing: 'glyph-casing',
	trim: 'glyph-trim',
	'heating-flow': 'glyph-heating-flow',
	'heating-return': 'glyph-heating-return',
	refrigerant: 'glyph-refrigerant',
	brine: 'glyph-brine',
	air: 'glyph-air',
	ground: 'glyph-ground',
	groundwater: 'glyph-groundwater',
	wall: 'glyph-wall',
	floor: 'glyph-floor',
};

/** What a face turned from the light is mixed towards. */
export const GLYPH_SHADE_TOKEN = 'glyph-shade';

/** What a washed face is mixed towards: the surface the glyphs stand on. */
export const GLYPH_WASH_TOKEN = 'glyph-wash';

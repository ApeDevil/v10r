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

/** A fixed surface a glyph can be shown on whatever the page's theme: the laboratory's two stages. */
export type GlyphSurface = 'light' | 'dark';

const CONTEXT_TOKENS: readonly string[] = (['ground', 'groundwater', 'wall', 'floor'] as const).map(
	(tone) => GLYPH_TONE_TOKENS[tone],
);

/**
 * The token that draws `token` on a fixed surface: the stage itself for the wash, and the day or
 * night value of the tones that are drawn see-through and so take on what is behind them.
 */
export function surfaceToken(token: string, surface: GlyphSurface): string {
	if (token === GLYPH_WASH_TOKEN) return `glyph-stage-${surface}`;
	return CONTEXT_TOKENS.includes(token) ? `${token}-${surface === 'dark' ? 'night' : 'day'}` : token;
}

/**
 * Glyph paths as SVG, in the two forms a portable experience needs (Functional Glyph Visual
 * Standard v1.0 — the website's own SVG backend, not a likeness of it):
 *
 * - `tokenMarkup`: fills that name design tokens (`var(--glyph-…)`), for a document that carries
 *   the tokens itself — the website, the MCP Apps View (which inlines them at build time);
 * - `pictureColors` + `pathElement`: every colour resolved to plain sRGB, for a standalone image
 *   that a chat, a link preview or an `<img>` shows without any stylesheet.
 *
 * Shared by every experience that draws glyphs (the product browser, the static image, the
 * glyph turntable), so their pictures cannot drift apart.
 */
import type { GlyphTone } from '#lib/glyphs/glyph-definition.ts';
import { type GlyphSvgPath, svgFill } from '#lib/glyphs/svg-backend.ts';
import { mixSrgb, type Srgb, srgbHex } from '#lib/styles/css-tokens.ts';

/** The design token each tone is drawn with (mirrors `#lib/components/3d/glyphs/glyph-tone-tokens.ts`). */
export const TONE_TOKEN = (tone: GlyphTone): string => `--glyph-${tone}`;
export const SHADE_TOKEN = '--glyph-shade';

/** Tones that change between day and night context (ground, groundwater, wall, floor). */
const CONTEXT_TONES = new Set<GlyphTone>(['ground', 'groundwater', 'wall', 'floor']);

/** How a fixed picture resolves a token to a colour: the caller reads them from `app.css`. */
export type TokenColor = (token: string) => Srgb | undefined;

export type PictureTheme = 'light' | 'dark';

export const escapeXml = (text: string): string =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const pathElement = (path: GlyphSvgPath, fill: string): string =>
	`<path d="${path.d}"${path.opacity < 1 ? ` fill-opacity="${path.opacity}"` : ''} style="fill:${fill}"/>`;

/** Paths whose fills name design tokens (see the module doc). */
export function tokenMarkup(paths: readonly GlyphSvgPath[], wash = 'var(--glyph-wash)'): string {
	return paths
		.map((path) =>
			pathElement(
				path,
				svgFill(path, (tone) => `var(${TONE_TOKEN(tone)})`, `var(${SHADE_TOKEN})`, wash),
			),
		)
		.join('');
}

export interface PictureColors {
	/** A path's fill as `#rrggbb`. */
	fill(path: GlyphSvgPath): string;
	/** The colour of a tone, lit fully. */
	tone(tone: GlyphTone): Srgb;
	stage: Srgb;
	shade: Srgb;
	/** Text on the stage. */
	ink: Srgb;
}

/**
 * Plain colours for a standalone picture: day or night context tones by `theme`, the wash being
 * the stage's own colour, so the image needs no custom properties and no `color-mix()`.
 */
export function pictureColors(color: TokenColor, theme: PictureTheme): PictureColors {
	const night = theme === 'dark';
	const fallback: Srgb = [0.5, 0.5, 0.5];
	const tone = (name: GlyphTone): Srgb =>
		color(CONTEXT_TONES.has(name) ? `${TONE_TOKEN(name)}-${night ? 'night' : 'day'}` : TONE_TOKEN(name)) ?? fallback;
	const stage = color(`--glyph-stage-${theme}`) ?? (night ? [0.1, 0.1, 0.12] : [0.98, 0.98, 0.98]);
	const shade = color(SHADE_TOKEN) ?? [0.1, 0.1, 0.12];
	const ink = color(night ? '--glyph-casing' : '--glyph-trim') ?? (night ? [0.9, 0.9, 0.9] : [0.2, 0.2, 0.25]);
	return {
		tone,
		stage,
		shade,
		ink,
		fill(path) {
			const base = path.leaving
				? mixSrgb(tone(path.leaving.tone), path.leaving.percent, tone(path.tone))
				: tone(path.tone);
			const lit = path.light === 100 ? base : mixSrgb(base, path.light, shade);
			return srgbHex(path.wash === 0 ? lit : mixSrgb(stage, path.wash, lit));
		},
	};
}

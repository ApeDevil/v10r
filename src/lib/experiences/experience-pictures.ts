/**
 * Standalone pictures of experience states, for readers that can only show an image (a chat
 * answer, a link preview, an `<img>`): one entry per experience that has a picture, each drawn
 * by that experience's own renderer with colours resolved to plain sRGB.
 */

import type { GlyphTone } from '#lib/glyphs/glyph-definition.ts';
import { detailAt } from '#lib/glyphs/glyph-detail.ts';
import { mixSrgb, srgbHex } from '#lib/styles/css-tokens.ts';
import type { PictureTheme, TokenColor } from './glyph-picture.ts';
import { escapeXml, pictureColors } from './glyph-picture.ts';
import { GLYPH_TURNTABLE_EXPERIENCE } from './glyph-turntable-experience.ts';
import { drawGlyph, glyphPictureSvg } from './glyph-turntable-picture.ts';
import { LIT_CUBE_EXPERIENCE } from './lit-cube-experience.ts';
import { CUBE_VIEW_BOX, type CubeFace, cubeFaces, cubeMarkup } from './lit-cube-geometry.ts';
import type { ParameterState } from './parameter-experience.ts';
import type { ProductBrowserState } from './product-browser-experience.ts';
import { pictureSvg as productBrowserPictureSvg } from './product-browser-picture.ts';
import { STATIC_IMAGE_EXPERIENCE, STATIC_IMAGE_GLYPH } from './static-image-experience.ts';

/** The lit cube's face fill naming tokens: its tone dimmed towards the shade by its light. */
export const cubeTokenFill = (tone: string) => (face: CubeFace) =>
	`color-mix(in srgb, var(--glyph-${tone}) ${Math.round(face.light * 100)}%, var(--glyph-shade))`;

export function litCubePictureSvg(state: ParameterState, color: TokenColor, theme: PictureTheme): string {
	const colors = pictureColors(color, theme);
	const tone = colors.tone(String(state.tone) as GlyphTone);
	const faces = cubeFaces(Number(state.yaw), Number(state.pitch), Number(state.light));
	const title = `Lit cube, turned ${state.yaw}°, tilted ${state.pitch}° — v10r portable experience`;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${CUBE_VIEW_BOX}" width="480" height="480" role="img" aria-label="${escapeXml(title)}">`,
		`<title>${escapeXml(title)}</title>`,
		`<rect x="-1" y="-1" width="2" height="2" fill="${srgbHex(colors.stage)}"/>`,
		cubeMarkup(faces, (face) => srgbHex(mixSrgb(tone, Math.round(face.light * 100), colors.shade))),
		'</svg>',
	].join('');
}

/** The standalone picture of a state of experience `id`; undefined where it has none. */
export function experiencePictureSvg(
	id: string,
	state: unknown,
	color: TokenColor,
	theme: PictureTheme,
): string | undefined {
	switch (id) {
		case STATIC_IMAGE_EXPERIENCE.id:
			return glyphPictureSvg(drawGlyph(STATIC_IMAGE_GLYPH, 'full', 0), STATIC_IMAGE_GLYPH, color, theme);
		case GLYPH_TURNTABLE_EXPERIENCE.id: {
			const values = state as ParameterState;
			const size = Number(values.size);
			return glyphPictureSvg(
				drawGlyph(String(values.glyph), detailAt(size), Number(values.yaw)),
				String(values.glyph),
				color,
				theme,
				size,
			);
		}
		case LIT_CUBE_EXPERIENCE.id:
			return litCubePictureSvg(state as ParameterState, color, theme);
		case 'product-browser':
			return productBrowserPictureSvg(state as ProductBrowserState, color, theme);
		default:
			return undefined;
	}
}

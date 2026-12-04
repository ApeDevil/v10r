/**
 * The one lighting rule both render backends apply, so a face has the same brightness as SVG
 * and as WebGL: a fixed light, a share of ambient, and a whole-percent result a CSS
 * `color-mix()` and a vertex colour can both state exactly.
 */
import type { Vec3 } from '#lib/schemas/product-composition.ts';

/** Towards the light: mostly from above, a little from the front right. Unit length. */
export const GLYPH_LIGHT: Vec3 = [0.2873, 0.8208, 0.4925];

const AMBIENT = 0.62;
const DIRECT = 0.38;

/** How much of its tone a face keeps, 0–100: a top face keeps the most, a face turned away the ambient share. */
export function faceLight(normal: Vec3): number {
	const facing = Math.max(0, normal[0] * GLYPH_LIGHT[0] + normal[1] * GLYPH_LIGHT[1] + normal[2] * GLYPH_LIGHT[2]);
	return Math.min(100, Math.round(100 * (AMBIENT + DIRECT * (facing / GLYPH_LIGHT[1]))));
}

/**
 * A face's colour from its tone and the shade, as sRGB channels 0–1: the arithmetic of the CSS
 * `color-mix(in srgb, tone light%, shade)` the SVG backend states, for a backend that must
 * compute the colour itself.
 */
export function faceColor(tone: Vec3, shade: Vec3, light: number): Vec3 {
	const keep = light / 100;
	return [
		tone[0] * keep + shade[0] * (1 - keep),
		tone[1] * keep + shade[1] * (1 - keep),
		tone[2] * keep + shade[2] * (1 - keep),
	];
}

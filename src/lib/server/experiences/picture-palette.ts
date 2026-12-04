/**
 * The colours a standalone experience picture is drawn with: the design tokens of `src/app.css`
 * (the `:root` block, which carries the day and the night context tones and both stage
 * colours), resolved once to plain sRGB.
 */
import { resolveColor, type Srgb, tokenBlock } from '#lib/styles/css-tokens.ts';
import appCss from '../../../app.css?raw';

const TOKENS = tokenBlock(appCss, ':root');
const resolved = new Map<string, Srgb | undefined>();

/** A token's colour from app.css (`--glyph-casing` → sRGB), or undefined when it is not a colour. */
export function pictureTokenColor(token: string): Srgb | undefined {
	if (!resolved.has(token)) resolved.set(token, resolveColor(token, TOKENS));
	return resolved.get(token);
}

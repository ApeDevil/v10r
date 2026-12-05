/**
 * The colours a standalone experience picture is drawn with: the design tokens of `src/app.css`
 * (the `:root` block, which carries the day and the night context tones and both stage
 * colours), resolved once to plain sRGB.
 */
import { resolveColor, type Srgb, tokenBlock } from '#lib/styles/css-tokens.ts';
import appCss from '../../../app.css?raw';

/** Parsed on first use, so importing the barrel (as the MCP route does) costs nothing. */
let tokens: ReturnType<typeof tokenBlock> | undefined;
const resolved = new Map<string, Srgb | undefined>();

/** A token's colour from app.css (`--glyph-casing` → sRGB), or undefined when it is not a colour. */
export function pictureTokenColor(token: string): Srgb | undefined {
	if (!tokens) tokens = tokenBlock(appCss, ':root');
	if (!resolved.has(token)) resolved.set(token, resolveColor(token, tokens));
	return resolved.get(token);
}

/**
 * Draw the icons of the ChatGPT plugin package (`mcp/chatgpt-plugin/assets/`, C3D-04, issue #62):
 * the Heat Pump class's original glyph, the product browser's entry, on the glyph stage of each
 * theme — the same kernel path and tokens as the published glyph pictures, so the listing shows
 * what the app shows.
 *
 *   bun run mcp:plugin:icons     # regenerate the four PNGs (commit the result)
 *
 * The directory wants square icons of at least 48×48 px; these are 512×512.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { drawGlyph, glyphPictureSvg } from '#lib/experiences/glyph-turntable-picture.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { resolveColor, tokenBlock } from '#lib/styles/css-tokens.ts';

const ROOT = join(import.meta.dir, '../..');
const OUT = join(ROOT, 'mcp/chatgpt-plugin/assets');
const SIZE = 512;

const css = readFileSync(join(ROOT, 'src/app.css'), 'utf8');
const glyph = HEAT_PUMP_CLASSES.find((entry) => entry.id === 'heat-pump')?.glyph;
if (!glyph) throw new Error('no Heat Pump glyph in the taxonomy');

mkdirSync(OUT, { recursive: true });
for (const theme of ['light', 'dark'] as const) {
	const tokens = tokenBlock(css, theme === 'light' ? ':root' : '.dark');
	const light = tokenBlock(css, ':root');
	const color = (token: string) => resolveColor(token, tokens) ?? resolveColor(token, light);
	const svg = glyphPictureSvg(drawGlyph(glyph, 'full', 0), glyph, color, theme, SIZE);
	const png = await sharp(Buffer.from(svg))
		.resize(SIZE, SIZE, { fit: 'contain', background: '#00000000' })
		.png()
		.toBuffer();
	const suffix = theme === 'light' ? '' : '-dark';
	for (const name of ['icon', 'logo']) await sharp(png).toFile(join(OUT, `${name}${suffix}.png`));
}
console.log(`wrote ${OUT}/{icon,logo}{,-dark}.png (${SIZE}×${SIZE})`);

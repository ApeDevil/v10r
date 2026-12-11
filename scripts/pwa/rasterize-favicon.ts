/**
 * Rasterize the brand favicon (`static/favicon.svg`) into the PNGs the page shell declares.
 *
 * Run: bun run pwa:favicon
 * Outputs are committed — this script runs once per favicon change, not at build time.
 *
 * Why: the SVG is a 407 KB Inkscape drawing (559 paths, ~98 KB brotli) that every page view
 * downloaded to paint a 16-pixel tab icon. The PNGs hold the same pixels at the sizes a tab
 * shows (16 CSS px at 1x, 2x and 3x) for 1–4 KB each. The SVG stays the canonical artwork.
 *
 * Equivalence by construction: Chromium itself rasterizes the SVG at each size (the renderer
 * that paints the icon in Chromium browsers), and the PNG re-encode is checked pixel for pixel
 * against that raster before it is written. Nothing is redrawn, rounded or quantized.
 * A preinstalled browser outside Playwright's cache: PLAYWRIGHT_CHROMIUM_EXECUTABLE.
 */
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const SOURCE = 'static/favicon.svg';
/** Tab icon: 16 CSS px at device pixel ratios 1, 2 and 3. Mirrors the icon links in `src/app.html`. */
const SIZES = [16, 32, 48] as const;

const svg = await readFile(SOURCE);
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
try {
	const page = await browser.newPage({ deviceScaleFactor: 1 });
	await page.setContent('<body style="margin:0;background:transparent"><img id="icon" alt=""></body>');
	for (const size of SIZES) {
		await page.evaluate(
			([source, px]) =>
				new Promise((resolve, reject) => {
					const img = document.getElementById('icon') as HTMLImageElement;
					img.onload = resolve;
					img.onerror = reject;
					img.width = px;
					img.height = px;
					img.src = source;
				}),
			[`data:image/svg+xml;base64,${svg.toString('base64')}`, size] as const,
		);
		const raster = await page.locator('#icon').screenshot({ omitBackground: true });
		const png = await sharp(raster).png({ compressionLevel: 9, adaptiveFiltering: true, palette: false }).toBuffer();
		const [before, after] = await Promise.all(
			[raster, png].map((buffer) => sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })),
		);
		if (after.info.width !== size || after.info.height !== size || !before.data.equals(after.data)) {
			throw new Error(`favicon-${size}.png: the re-encoded pixels differ from Chromium's raster`);
		}
		await Bun.write(`static/favicon-${size}.png`, png);
		console.log(`✓ static/favicon-${size}.png (${size}x${size}, ${png.byteLength} B)`);
	}
} finally {
	await browser.close();
}

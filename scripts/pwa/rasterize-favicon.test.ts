import { readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

/** The page shell's tab icons: every page view, direct `ssr = false` visits included, fetches one. */
const shell = readFileSync('src/app.html', 'utf8');
const icons = [...shell.matchAll(/<link rel="icon"([^>]*)\/>/g)].map(([, attributes]) => ({
	href: attributes.match(/href="([^"]+)"/)?.[1] ?? '',
	sizes: attributes.match(/sizes="(\d+)x(\d+)"/),
	type: attributes.match(/type="([^"]+)"/)?.[1],
}));

describe('tab icon delivery', () => {
	it('declares the PNG rasters of the favicon, never the 407 KB drawing', () => {
		expect(icons.map((icon) => icon.href)).toEqual(['/favicon-16.png', '/favicon-32.png', '/favicon-48.png']);
	});

	it.each(icons)('$href is a PNG of its declared size and stays small', async ({ href, sizes, type }) => {
		const file = `static${href}`;
		const meta = await sharp(file).metadata();
		expect(type).toBe('image/png');
		expect(meta.format).toBe('png');
		expect([meta.width, meta.height]).toEqual([Number(sizes?.[1]), Number(sizes?.[2])]);
		// A 48 px raster of the current artwork is 3.6 KB; a redrawn icon over 8 KB needs a look first.
		expect(statSync(file).size).toBeLessThan(8 * 1024);
	});
});

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { resolveColor, tokenBlock } from '#lib/styles/css-tokens.ts';
import { pictureColors } from './glyph-picture.ts';
import { plateSvg } from './product-browser-package.ts';
import digest from './product-browser-publication.digest.json';
import {
	PUBLICATION_INDEX_PATH,
	PUBLISHED_CLASS_IDS,
	publicationIndexMarkdown,
	publicationMarkdown,
	publicationPaths,
	publicationSvgs,
} from './product-browser-publication.ts';
import { PACKAGE_PATHS } from './product-browser-publication-paths.ts';

const ROOT = join(__dirname, '../../..');
const served = (sitePath: string) => join(ROOT, 'static', sitePath);
const tokens = tokenBlock(readFileSync(join(ROOT, 'src/app.css'), 'utf8'), ':root');
const color = (token: string) => resolveColor(token, tokens);
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const STALE = 'stale: run `bun run experiences:publication:build`';

describe('the product browser publication', () => {
	it('publishes every class and the entry, with a picture of its own glyph per class', () => {
		expect(PUBLISHED_CLASS_IDS).toEqual(['', ...HEAT_PUMP_CLASSES.map((entry) => entry.id)]);
		for (const classId of PUBLISHED_CLASS_IDS) {
			const paths = publicationPaths(classId);
			expect(existsSync(served(paths.stagePicture)), paths.stagePicture).toBe(true);
			expect(existsSync(served(paths.markdown)), paths.markdown).toBe(true);
			if (classId !== '') expect(existsSync(served(paths.glyphPicture ?? '')), paths.glyphPicture).toBe(true);
		}
	});

	it('rasterised every picture from the SVG the kernel draws today', () => {
		const expected: Record<string, string> = {};
		for (const classId of PUBLISHED_CLASS_IDS) {
			const paths = publicationPaths(classId);
			const svgs = publicationSvgs(classId, color);
			expected[paths.stagePicture] = sha(svgs.stage);
			if (paths.glyphPicture && svgs.glyph) expected[paths.glyphPicture] = sha(svgs.glyph);
		}
		expected[PACKAGE_PATHS.plate] = sha(plateSvg(pictureColors(color, 'light'), false));
		expect(digest, STALE).toEqual(expected);
	});

	it('serves the markdown pages exactly as they are derived', () => {
		for (const classId of PUBLISHED_CLASS_IDS) {
			const path = publicationPaths(classId).markdown;
			expect(readFileSync(served(path), 'utf8'), `${path} ${STALE}`).toBe(publicationMarkdown(classId));
		}
		expect(readFileSync(served(PUBLICATION_INDEX_PATH), 'utf8'), STALE).toBe(publicationIndexMarkdown());
	});

	it('links every step as an explicit address: each kind, up, the index and the interactive page', () => {
		const text = publicationMarkdown('heat-pump/air-to-water');
		for (const kind of ['outdoor-monobloc', 'split', 'indoor-monobloc', 'indoor-installation']) {
			expect(text).toContain(`/showcases/3d/product-browser/heat-pump/air-to-water/${kind}.md)`);
			expect(text).toContain(`/showcases/3d/product-browser/heat-pump/air-to-water/${kind}.glyph.png)`);
		}
		expect(text).toContain('Up: [Heat Pump](https://www.v10r.dev/showcases/3d/product-browser/heat-pump.md)');
		expect(text).toContain(PUBLICATION_INDEX_PATH);
		expect(text).toContain('](https://www.v10r.dev/showcases/3d/product-browser/heat-pump/air-to-water)');
	});

	it('names same-named classes by their place, and carries the caveat and the depiction notes', () => {
		const split = publicationMarkdown('heat-pump/air-to-water/split/indoor-unit');
		const monobloc = publicationMarkdown('heat-pump/air-to-water/outdoor-monobloc/indoor-unit');
		expect(split.split('\n')[0]).not.toBe(monobloc.split('\n')[0]);
		expect(monobloc).toContain('Depiction provisional:');
		expect(split).toContain('illustrative');
	});
});

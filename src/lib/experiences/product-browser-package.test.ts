import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { resolveColor, tokenBlock } from '#lib/styles/css-tokens.ts';
import { glyphModelsGlb, modelPalette } from './glyph-models.ts';
import { pictureColors } from './glyph-picture.ts';
import {
	PACKAGE_FORMAT,
	PACKAGE_GLYPHS,
	PLATE_HEIGHT,
	PLATE_WIDTH,
	packageDescription,
	packageDocument,
	plateSvg,
	TURN_SCRIPT,
} from './product-browser-package.ts';
import { PUBLISHED_CLASS_IDS, publicationPaths } from './product-browser-publication.ts';
import { PACKAGE_PATHS } from './product-browser-publication-paths.ts';

const ROOT = join(__dirname, '../../..');
const served = (sitePath: string) => join(ROOT, 'static', sitePath);
const tokens = tokenBlock(readFileSync(join(ROOT, 'src/app.css'), 'utf8'), ':root');
const colors = pictureColors((token: string) => resolveColor(token, tokens), 'light');
const STALE = 'stale: run `bun run experiences:publication:build`';

/** A PNG's pixel size from its header, as the build measured it. */
function pngSize(sitePath: string): readonly [number, number] {
	const bytes = readFileSync(served(sitePath));
	return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}
const sizes = new Map(
	[
		PACKAGE_PATHS.plate,
		...PUBLISHED_CLASS_IDS.flatMap((id) => {
			const paths = publicationPaths(id);
			return paths.glyphPicture ? [paths.stagePicture, paths.glyphPicture] : [paths.stagePicture];
		}),
	].map((path) => [path, pngSize(path)] as const),
);
const models = glyphModelsGlb(glyphLibrary(HEAT_PUMP_GLYPHS), PACKAGE_GLYPHS, modelPalette(colors));
const description = packageDescription(sizes, models.nodes);

describe('the product browser experience package', () => {
	it('serves every package file exactly as the canonical sources derive it', () => {
		expect(Buffer.compare(readFileSync(served(PACKAGE_PATHS.models)), Buffer.from(models.glb)), STALE).toBe(0);
		expect(readFileSync(served(PACKAGE_PATHS.description), 'utf8'), STALE).toBe(
			`${JSON.stringify(description, null, '\t')}\n`,
		);
		expect(readFileSync(served(PACKAGE_PATHS.plateSvg), 'utf8'), STALE).toBe(plateSvg(colors, true));
		expect(readFileSync(served(PACKAGE_PATHS.document), 'utf8'), STALE).toBe(
			packageDocument(colors, { standalone: false }),
		);
		expect(readFileSync(served(PACKAGE_PATHS.script), 'utf8'), STALE).toBe(TURN_SCRIPT);
	});

	it('describes the whole hierarchy with its moves, pictures and addresses in one file', () => {
		expect(description.format).toBe(PACKAGE_FORMAT);
		expect(description.classes.map((entry) => entry.id)).toEqual(HEAT_PUMP_CLASSES.map((entry) => entry.id));
		const split = description.classes.find((entry) => entry.id === 'heat-pump/air-to-water/split');
		expect(split?.children).toEqual([
			'heat-pump/air-to-water/split/indoor-unit-and-outdoor-unit',
			'heat-pump/air-to-water/split/indoor-unit',
			'heat-pump/air-to-water/split/outdoor-unit',
		]);
		expect(split?.parent).toBe('heat-pump/air-to-water');
		expect(split?.page).toBe('https://www.v10r.dev/showcases/3d/product-browser/heat-pump/air-to-water/split');
		expect(Object.keys(split?.stagePicture.regions ?? {})).toEqual(
			expect.arrayContaining(['heat-pump', 'heat-pump/air-to-water', ...(split?.children ?? [])]),
		);
		expect(description.actions.map((action) => action.name)).toEqual(['view', 'open', 'up', 'find']);
		expect(description.entry.children).toEqual(['heat-pump']);
	});

	it('places every class inside its pictures: plate cells and stage regions within the image', () => {
		expect(pngSize(PACKAGE_PATHS.plate)).toEqual([PLATE_WIDTH, PLATE_HEIGHT]);
		for (const entry of description.classes) {
			const [x, y, w, h] = entry.plateRegion ?? [0, 0, 0, 0];
			expect(x + w <= PLATE_WIDTH && y + h <= PLATE_HEIGHT && w > 0 && h > 0, entry.id).toBe(true);
			const { width, height, regions } = entry.stagePicture;
			for (const [id, [rx, ry, rw, rh]] of Object.entries(regions))
				expect(rx >= 0 && ry >= 0 && rx + rw <= width + 1 && ry + rh <= height + 1, `${entry.id} → ${id}`).toBe(true);
		}
	});

	it('writes one glTF 2.0 binary with a node per glyph, unlit, colours baked', () => {
		const glb = models.glb;
		const view = new DataView(glb.buffer, glb.byteOffset);
		expect(view.getUint32(0, true)).toBe(0x46546c67);
		expect(view.getUint32(8, true)).toBe(glb.length);
		const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + view.getUint32(12, true))));
		expect(json.asset.version).toBe('2.0');
		expect(json.nodes.map((node: { name: string }) => node.name)).toEqual(PACKAGE_GLYPHS);
		expect(json.extensionsUsed).toEqual(['KHR_materials_unlit']);
		expect(models.nodes.every((node) => node.triangles > 0)).toBe(true);
	});

	it('keeps the document navigable without scripts: one section per state, linked by class id', () => {
		const html = packageDocument(colors, { standalone: false });
		expect(html.match(/<section class="state"/g)).toHaveLength(PUBLISHED_CLASS_IDS.length);
		expect(html).toContain('<section class="state" id="heat-pump/air-to-water/split">');
		expect(html).toContain('href="#heat-pump/air-to-water/split/indoor-unit"');
		expect(html).toContain('src="heat-pump/air-to-water/split/indoor-unit.glyph.png"');
		expect(html).toContain(
			'href="https://www.v10r.dev/showcases/3d/product-browser/heat-pump/air-to-water/split/indoor-unit">Continue on v10r.dev',
		);
	});

	it('stays a small page when served: pictures and models next to it, not inside it', () => {
		// The site's document ratchet (doc_html_kb, 5 KB gzip) measures every served HTML file.
		const html = packageDocument(colors, { standalone: false });
		expect(gzipSync(html).length).toBeLessThan(4.5 * 1024);
		expect(html).not.toContain('<symbol');
		expect(html).toContain('<script src="experience.js" defer></script>');
	});

	it('carries everything in the standalone form: inline SVG glyphs, the script and the models', () => {
		const html = packageDocument(colors, { standalone: true, models: models.glb });
		expect(html).toContain('<symbol id="g-split-system"');
		expect(html).toContain(Buffer.from(models.glb).toString('base64'));
		expect(html).toContain(TURN_SCRIPT);
		expect(html).toContain('href="https://www.v10r.dev/showcases/3d/product-browser/experience.json"');
		expect(html).not.toContain(' src="');
	});
});

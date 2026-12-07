/**
 * Writes the product browser's static publication (`#lib/experiences/product-browser-publication.ts`)
 * into `static/`: per state a stage picture (PNG), a glyph picture (PNG) and a markdown page,
 * plus the class index. Rasterised with sharp (librsvg) from the canonical SVG, at build time, so
 * production serves plain files and renders nothing per request.
 *
 *   bun run experiences:publication:build    write every file and the digest
 *   … -- --standalone <file>                  also write the standalone package document there
 *
 * The digest (`product-browser-publication.digest.json`) records, per picture, the SHA-256 of
 * the SVG it was rasterised from; `product-browser-publication.test.ts` recomputes the SVGs and
 * the markdown and fails when a file is stale. Never edit the outputs by hand.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { glyphModelFiles } from '#lib/experiences/glyph-model-files.ts';
import { glyphModelsGlb, modelPalette } from '#lib/experiences/glyph-models.ts';
import { pictureColors } from '#lib/experiences/glyph-picture.ts';
import { packageBrowserDocument, packageBrowserGuide, packageBrowserScript } from '#lib/experiences/package-browser.ts';
import {
	PACKAGE_GLYPHS,
	packageDescription,
	packageDocument,
	plateSvg,
	TURN_SCRIPT,
} from '#lib/experiences/product-browser-package.ts';
import {
	GLYPH_PICTURE_WIDTH,
	PUBLICATION_INDEX_PATH,
	PUBLISHED_CLASS_IDS,
	publicationIndexMarkdown,
	publicationMarkdown,
	publicationPaths,
	publicationSvgs,
	STAGE_PICTURE_WIDTH,
} from '#lib/experiences/product-browser-publication.ts';
import {
	GLYPH_MODEL_CLASS,
	PACKAGE_BROWSER_PATHS,
	PACKAGE_PATHS,
} from '#lib/experiences/product-browser-publication-paths.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { resolveColor, tokenBlock } from '#lib/styles/css-tokens.ts';

const ROOT = join(import.meta.dir, '../..');
const STATIC = join(ROOT, 'static');
const DIGEST = join(ROOT, 'src/lib/experiences/product-browser-publication.digest.json');

const tokens = tokenBlock(readFileSync(join(ROOT, 'src/app.css'), 'utf8'), ':root');
const color = (token: string) => resolveColor(token, tokens);
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

function write(sitePath: string, content: string | Buffer) {
	const file = join(STATIC, sitePath);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, content);
}

async function png(svg: string, width: number): Promise<Buffer> {
	// Deterministic output: no metadata, fixed compression, palette off.
	return sharp(Buffer.from(svg), { density: 192 })
		.resize({ width })
		.png({ compressionLevel: 9, adaptiveFiltering: false })
		.toBuffer();
}

const digest: Record<string, string> = {};
const sizes = new Map<string, readonly [number, number]>();
async function picture(sitePath: string, svg: string, width: number) {
	const bytes = await png(svg, width);
	const meta = await sharp(bytes).metadata();
	sizes.set(sitePath, [meta.width ?? 0, meta.height ?? 0]);
	write(sitePath, bytes);
	digest[sitePath] = sha(svg);
}
for (const classId of PUBLISHED_CLASS_IDS) {
	const paths = publicationPaths(classId);
	const svgs = publicationSvgs(classId, color);
	await picture(paths.stagePicture, svgs.stage, STAGE_PICTURE_WIDTH);
	if (paths.glyphPicture && svgs.glyph) await picture(paths.glyphPicture, svgs.glyph, GLYPH_PICTURE_WIDTH);
	write(paths.markdown, publicationMarkdown(classId));
}
write(PUBLICATION_INDEX_PATH, publicationIndexMarkdown());

// The experience package (`product-browser-package.ts`).
const colors = pictureColors(color, 'light');
const plate = plateSvg(colors, false);
await picture(PACKAGE_PATHS.plate, plate, Number(plate.match(/width="(\d+)"/)?.[1]));
write(PACKAGE_PATHS.plateSvg, plateSvg(colors, true));
const models = glyphModelsGlb(glyphLibrary(HEAT_PUMP_GLYPHS), PACKAGE_GLYPHS, modelPalette(colors));
write(PACKAGE_PATHS.models, Buffer.from(models.glb));
const description = `${JSON.stringify(packageDescription(sizes, models), null, '\t')}\n`;
write(PACKAGE_PATHS.description, description);
write(PACKAGE_PATHS.document, packageDocument(colors, { standalone: false }));
write(PACKAGE_PATHS.script, TURN_SCRIPT);
// The whole browser as one interactive 3D view over the package (`package-browser.ts`, C3D-02).
write(PACKAGE_BROWSER_PATHS.document, packageBrowserDocument('served', sha(description), colors));
const browserScript = packageBrowserScript(sha(description), colors);
write(PACKAGE_BROWSER_PATHS.script, browserScript);
write(
	PACKAGE_BROWSER_PATHS.guide,
	packageBrowserGuide(sha(description), createHash('sha256').update(models.glb).digest('hex'), colors, browserScript),
);
// One glyph alone in every form (`glyph-model-files.ts`, C3D-01).
const modelGlyph = HEAT_PUMP_CLASSES.find((entry) => entry.id === GLYPH_MODEL_CLASS)?.glyph ?? '';
const one = glyphModelFiles(
	GLYPH_MODEL_CLASS,
	glyphModelsGlb(glyphLibrary(HEAT_PUMP_GLYPHS), [modelGlyph], modelPalette(colors)).glb,
	colors,
);
write(one.paths.binary, Buffer.from(one.glb));
write(one.paths.text, one.gltf);
write(one.paths.mesh, one.meshJson);
write(one.paths.viewer, one.viewer);
write(one.paths.guide, one.guide);
// The standalone document is a file to hand to a host, never served: written only on request.
const standaloneAt = process.argv.indexOf('--standalone');
if (standaloneAt > 0 && process.argv[standaloneAt + 1]) {
	writeFileSync(process.argv[standaloneAt + 1], packageDocument(colors, { standalone: true, models: models.glb }));
	console.log(`wrote the standalone package document to ${process.argv[standaloneAt + 1]}`);
}

writeFileSync(DIGEST, `${JSON.stringify(digest, null, '\t')}\n`);
console.log(
	`wrote ${Object.keys(digest).length} pictures, ${PUBLISHED_CLASS_IDS.length + 1} markdown pages and the experience package (${Object.keys(PACKAGE_PATHS).length} files)`,
);

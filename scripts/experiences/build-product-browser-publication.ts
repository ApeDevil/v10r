/**
 * Writes the product browser's static publication (`#lib/experiences/product-browser-publication.ts`)
 * into `static/`: per state a stage picture (PNG), a glyph picture (PNG) and a markdown page,
 * plus the class index. Rasterised with sharp (librsvg) from the canonical SVG, at build time, so
 * production serves plain files and renders nothing per request.
 *
 *   bun run experiences:publication:build    write every file and the digest
 *
 * The digest (`product-browser-publication.digest.json`) records, per picture, the SHA-256 of
 * the SVG it was rasterised from; `product-browser-publication.test.ts` recomputes the SVGs and
 * the markdown and fails when a file is stale. Never edit the outputs by hand.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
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
for (const classId of PUBLISHED_CLASS_IDS) {
	const paths = publicationPaths(classId);
	const svgs = publicationSvgs(classId, color);
	write(paths.stagePicture, await png(svgs.stage, STAGE_PICTURE_WIDTH));
	digest[paths.stagePicture] = sha(svgs.stage);
	if (paths.glyphPicture && svgs.glyph) {
		write(paths.glyphPicture, await png(svgs.glyph, GLYPH_PICTURE_WIDTH));
		digest[paths.glyphPicture] = sha(svgs.glyph);
	}
	write(paths.markdown, publicationMarkdown(classId));
}
write(PUBLICATION_INDEX_PATH, publicationIndexMarkdown());
writeFileSync(DIGEST, `${JSON.stringify(digest, null, '\t')}\n`);
console.log(`wrote ${Object.keys(digest).length} pictures and ${PUBLISHED_CLASS_IDS.length + 1} markdown pages`);

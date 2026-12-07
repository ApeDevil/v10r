/**
 * The product browser's static publication: for every state, files a reader can use without
 * running the browser, without an account and without a connection — published next to the page
 * they stand for, as plain static assets (no route, no function, CDN-cached).
 *
 * - **stage picture** `<page>.png`: the page's stage (the class with its kinds, or the class
 *   alone), drawn by `pictureSvg` — the website's own stage, pose and paths — and rasterised;
 * - **glyph picture** `<page>.glyph.png`: the class's own glyph alone, drawn by the glyph
 *   turntable's kernel path (`drawGlyph`);
 * - **markdown page** `<page>.md`: the state as hypertext — the class, what its glyph shows, its
 *   pictures as Markdown images, every kind with its glyph picture, and an explicit link for each
 *   step (into a kind, up, the index, the interactive page).
 *
 * PNG, not SVG, because a chat client that shows images inline renders raster images it can
 * proxy; an SVG is a document. Every file is derived from the canonical definitions (taxonomy,
 * glyph library, Functional Glyph Visual Standard v1.0 colours from `app.css`): nothing here is
 * drawn or written by hand. `scripts/experiences/build-product-browser-publication.ts` writes
 * them; `product-browser-publication.test.ts` fails when one no longer matches its source.
 */

import { SITE_ORIGIN } from './experience-address.ts';
import { classPathLabel, PRODUCT_BROWSER_EXPERIENCE } from './product-browser-experience.ts';
import {
	GLYPH_MODEL_CLASS,
	GLYPH_PICTURE_WIDTH,
	glyphModelPaths,
	PACKAGE_BROWSER_PATHS,
	PACKAGE_PATHS,
	PUBLICATION_INDEX_PATH,
	publicationPaths,
} from './product-browser-publication-paths.ts';

export {
	GLYPH_PICTURE_WIDTH,
	PUBLICATION_INDEX_PATH,
	type PublicationPaths,
	publicationPaths,
	STAGE_PICTURE_WIDTH,
} from './product-browser-publication-paths.ts';

import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import type { TokenColor } from './glyph-picture.ts';
import { GLYPH_TURNTABLE_LIBRARY } from './glyph-turntable-experience.ts';
import { drawGlyph, glyphPictureSvg } from './glyph-turntable-picture.ts';
import { pictureSvg } from './product-browser-picture.ts';

/** Every published state: the entry and each class. */
export const PUBLISHED_CLASS_IDS: readonly string[] = ['', ...HEAT_PUMP_CLASSES.map((entry) => entry.id)];

const byId = new Map(HEAT_PUMP_CLASSES.map((entry) => [entry.id, entry]));

/** What a class's glyph shows, from the glyph library. */
export const glyphIntent = (classId: string): string | undefined => {
	const glyph = byId.get(classId)?.glyph;
	return glyph ? GLYPH_TURNTABLE_LIBRARY.get(glyph)?.intent : undefined;
};

/** A class's name with its place, for alt text: same-named classes under different parents differ. */
export function placedName(classId: string): string {
	const chain = classPathLabel(classId).split(' › ');
	const label = chain.pop() ?? classId;
	return chain.length === 0 ? label : `${label} (under ${chain.join(' › ')})`;
}

/** Alt text of a stage picture: what is on show, in words. */
export function stagePictureAlt(classId: string): string {
	const snapshot = PRODUCT_BROWSER_EXPERIENCE.snapshot({ classId });
	const kinds = snapshot.shown.map((entry) => entry.label).join(', ');
	if (!snapshot.current) return `Heat pump product classes drawn as v10r functional glyphs: ${kinds}`;
	return snapshot.unfolded
		? `Heat pump class ${placedName(snapshot.current.id)} and its kinds (${kinds}), drawn as v10r functional glyphs`
		: `Heat pump class ${placedName(snapshot.current.id)}, drawn as a v10r functional glyph`;
}

/** Alt text of a glyph picture. */
export const glyphPictureAlt = (classId: string): string =>
	`v10r functional glyph of the heat pump class ${placedName(classId)}`;

/** The pictures of one state as standalone SVG documents, ready to rasterise. */
export function publicationSvgs(classId: string, color: TokenColor): { stage: string; glyph?: string } {
	const glyph = byId.get(classId)?.glyph;
	return {
		stage: pictureSvg({ classId }, color, 'light'),
		...(glyph
			? { glyph: glyphPictureSvg(drawGlyph(glyph, 'full', 0), glyph, color, 'light', GLYPH_PICTURE_WIDTH) }
			: {}),
	};
}

const absolute = (path: string) => `${SITE_ORIGIN}${path}`;
const mdLink = (label: string, path: string) => `[${label.replace(/[[\]]/g, '')}](${absolute(path)})`;
const mdImage = (alt: string, path: string) => `![${alt.replace(/[[\]]/g, '')}](${absolute(path)})`;
const stateJson = (classId: string) =>
	`${SITE_ORIGIN}/api/experiences/product-browser/state${classId === '' ? '' : `?class=${encodeURIComponent(classId)}`}`;

/** The markdown page of one state (see the module doc). */
export function publicationMarkdown(classId: string): string {
	const snapshot = PRODUCT_BROWSER_EXPERIENCE.snapshot({ classId });
	const paths = publicationPaths(classId);
	const current = snapshot.current;
	const lines: string[] = [];

	lines.push(
		current ? `# ${placedName(current.id)}: heat pump class` : '# Heat pump product classes',
		'',
		`Part of the Velociraptor (v10r) 3D Product Browser, which shows an illustrative heat pump hierarchy as functional glyphs: small technical pictures of what each class is. [Open this view interactively](${absolute(paths.page)}).`,
		'',
		mdImage(stagePictureAlt(classId), paths.stagePicture),
		'',
	);
	if (current) {
		lines.push(`Place in the hierarchy: ${classPathLabel(current.id)}`, '');
		const intent = glyphIntent(current.id);
		if (intent) lines.push(`What its glyph shows: ${intent}`, '');
		if (current.depiction !== 'settled' && current.note)
			lines.push(`Depiction ${current.depiction}: ${current.note}`, '');
	}

	if (snapshot.unfolded || !current) {
		lines.push(current ? `## Kinds of ${current.label} (${snapshot.shown.length})` : '## Classes', '');
		for (const entry of snapshot.shown) {
			const child = publicationPaths(entry.id);
			lines.push(`### ${entry.label}`, '');
			if (child.glyphPicture) lines.push(mdImage(glyphPictureAlt(entry.id), child.glyphPicture), '');
			const intent = glyphIntent(entry.id);
			if (intent) lines.push(intent, '');
			if (entry.depiction !== 'settled' && entry.note) lines.push(`Depiction ${entry.depiction}: ${entry.note}`, '');
			lines.push(
				`${entry.children > 0 ? `${entry.children} kinds below it. ` : ''}Explore: ${mdLink(`${entry.label} (text and pictures)`, child.markdown)} · ${mdLink('interactive page', child.page)}`,
				'',
			);
		}
	} else {
		lines.push(`${current.label} has no kinds below it in this hierarchy.`, '');
	}

	lines.push('## Navigate', '');
	if (snapshot.up !== undefined) {
		const up = snapshot.up.classId;
		lines.push(
			`- Up: ${mdLink(up === '' ? 'all heat pump classes' : classPathLabel(up), publicationPaths(up).markdown)}`,
		);
	}
	lines.push(
		`- Open the whole browser here as one interactive 3D view (select a model to unfold it into its kinds, up and back; the original 3D glyphs; an HTML document to preview as is): ${mdLink('3D Product Browser in one view', PACKAGE_BROWSER_PATHS.guide)}`,
		`- Every class at once: ${mdLink('index of heat pump classes', PUBLICATION_INDEX_PATH)}`,
		`- This view on the website (same state, interactive, SVG or WebGL): ${absolute(paths.page)}`,
		`- This state as JSON: ${stateJson(classId)}`,
		`- The whole browser in one self-contained document (original SVG glyphs, links to move, 3D turn): ${absolute(PACKAGE_PATHS.document)}#${classId === '' ? 'entry' : classId}`,
		`- The whole browser as data (classes, moves, pictures with click regions, 3D models): ${absolute(PACKAGE_PATHS.description)}`,
		`- One original glyph as an interactive 3D model (self-contained HTML viewer for a chat preview, GLB, glTF): ${mdLink(`${classPathLabel(GLYPH_MODEL_CLASS)} in 3D`, glyphModelPaths(GLYPH_MODEL_CLASS).guide)}`,
		'',
		'## About these pictures',
		'',
		'The PNG pictures are original renderings of the v10r glyph definitions (the same geometry and colours as the website), not illustrations of a particular product. An assistant may show them inline as Markdown images and link this page as their source.',
		'',
		`_${snapshot.caveat}_`,
		'',
	);
	return lines.join('\n');
}

/** The index: every class as a nested list with its glyph picture and links. */
export function publicationIndexMarkdown(): string {
	const lines = [
		'# Heat pump product classes: index',
		'',
		`Every class of the Velociraptor (v10r) 3D Product Browser, with its functional glyph. Each class links to a text page with its pictures and its kinds, and to the interactive view. Start at the top: ${mdLink('heat pump classes', publicationPaths('').markdown)}.`,
		'',
		mdImage('Every heat pump class as its v10r functional glyph, one picture', PACKAGE_PATHS.plate),
		'',
		`Explore it here as one interactive 3D view: ${mdLink('3D Product Browser in one view', PACKAGE_BROWSER_PATHS.guide)} (select a model to unfold it into its kinds; an HTML document to preview as is, the original 3D glyphs from the package below).`,
		'',
		`The whole browser in one request: ${mdLink('experience.html', PACKAGE_PATHS.document)} (a self-contained document: every class with its original SVG glyph, links to move, 3D turn with scripts) or ${mdLink('experience.json', PACKAGE_PATHS.description)} (the same as data). 3D geometry of every glyph: ${mdLink('glyphs.glb', PACKAGE_PATHS.models)} (glTF 2.0); one glyph as an interactive 3D model with a self-contained viewer: ${mdLink(`${classPathLabel(GLYPH_MODEL_CLASS)} in 3D`, glyphModelPaths(GLYPH_MODEL_CLASS).guide)}. The picture above is ${mdLink('glyph-plate.png', PACKAGE_PATHS.plate)}; its cells are listed in experience.json.`,
		'',
	];
	for (const entry of HEAT_PUMP_CLASSES) {
		const depth = entry.id.split('/').length - 1;
		const paths = publicationPaths(entry.id);
		const intent = glyphIntent(entry.id);
		lines.push(
			`${'  '.repeat(depth)}- ${mdLink(entry.label, paths.markdown)}${entry.depiction === 'settled' ? '' : ` (${entry.depiction})`}${intent ? `: ${intent}` : ''} · glyph: ${absolute(paths.glyphPicture ?? paths.stagePicture)}`,
		);
	}
	lines.push('', `_${PRODUCT_BROWSER_EXPERIENCE.snapshot({ classId: '' }).caveat}_`, '');
	return lines.join('\n');
}

/**
 * The glyph turntable's picture (E4) and the static image (E1): one glyph from the library, posed
 * and turned with the stage's own functions (`layoutPose` turns a glyph about its vertical axis
 * exactly as the browser's ambient motion does), drawn by the kernel's SVG backend.
 */

import type { GlyphDetail } from '#lib/glyphs/glyph-detail.ts';
import { atDetail } from '#lib/glyphs/glyph-detail.ts';
import { type GlyphPose, poseOf } from '#lib/glyphs/glyph-pose.ts';
import { layoutPose } from '#lib/glyphs/glyph-transition.ts';
import { GLYPH_VIEW_BOX, type GlyphSvgPath, svgPaths } from '#lib/glyphs/svg-backend.ts';
import { srgbHex } from '#lib/styles/css-tokens.ts';
import { escapeXml, type PictureTheme, pathElement, pictureColors, type TokenColor } from './glyph-picture.ts';
import { GLYPH_TURNTABLE_LIBRARY, glyphName } from './glyph-turntable-experience.ts';

export interface GlyphDrawing {
	paths: GlyphSvgPath[];
	viewBox: string;
}

/** One glyph at a detail level, turned by `yawDegrees`, as a pose; undefined for an unknown id. */
function turnedPose(glyph: string, detail: GlyphDetail, yawDegrees: number): GlyphPose | undefined {
	if (!GLYPH_TURNTABLE_LIBRARY.has(glyph)) return undefined;
	const pose = atDetail(poseOf(GLYPH_TURNTABLE_LIBRARY, glyph), detail);
	return layoutPose({
		items: [{ key: glyph, pose, slot: { origin: [0, 0, 0], scale: 1 }, yaw: (yawDegrees * Math.PI) / 180 }],
	});
}

/** The turned glyph as SVG paths; an unknown id draws nothing. */
export function drawGlyph(glyph: string, detail: GlyphDetail, yawDegrees: number): GlyphDrawing {
	const pose = turnedPose(glyph, detail, yawDegrees);
	return { paths: pose ? svgPaths(pose) : [], viewBox: GLYPH_VIEW_BOX };
}

/** The drawing as a standalone image (colours resolved, a stage behind it, a title for readers). */
export function glyphPictureSvg(
	drawing: GlyphDrawing,
	glyph: string,
	color: TokenColor,
	theme: PictureTheme,
	pixels = 480,
): string {
	const colors = pictureColors(color, theme);
	const [x, y, w, h] = drawing.viewBox.split(' ').map(Number);
	const title = `${glyphName(glyph)} — v10r functional glyph`;
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${drawing.viewBox}" width="${pixels}" height="${pixels}" role="img" aria-label="${escapeXml(title)}">`,
		`<title>${escapeXml(title)}</title>`,
		`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${srgbHex(colors.stage)}"/>`,
		drawing.paths.map((path) => pathElement(path, colors.fill(path))).join(''),
		'</svg>',
	].join('');
}

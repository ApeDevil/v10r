/**
 * What a product-browser state looks like, drawn from the state alone: the same stage
 * (`classStage`), the same pose and the same SVG paths the website draws, so a reconstruction in
 * another host is the website's picture, not a likeness of it (Functional Glyph Visual Standard
 * v1.0: look, detail by size, day/night context tones).
 *
 * Two outputs:
 * - `stageMarkup`: SVG markup whose fills name design tokens (`var(--glyph-…)`), for a document
 *   that carries the tokens itself (the MCP Apps View, which inlines them at build time);
 * - `pictureSvg`: a standalone image with every colour resolved to plain sRGB and its labels
 *   drawn in, for a reader that can only show an image (a chat message, an `<img>`, a preview).
 */

import type { GlyphTone } from '#lib/glyphs/glyph-definition.ts';
import { glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { layoutFrame, layoutPose } from '#lib/glyphs/glyph-transition.ts';
import { type GlyphSvgPath, SVG_UNITS, svgFill, svgPaths } from '#lib/glyphs/svg-backend.ts';
import {
	type ClassStage,
	classStage,
	type StageWidth,
	stageViewBox,
} from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { mixSrgb, type Srgb, srgbHex } from '#lib/styles/css-tokens.ts';
import type { ProductBrowserState } from './product-browser-experience.ts';

const LIBRARY = glyphLibrary(HEAT_PUMP_GLYPHS);

/** The design token each tone is drawn with (mirrors `#lib/components/3d/glyphs/glyph-tone-tokens.ts`). */
export const TONE_TOKEN = (tone: GlyphTone): string => `--glyph-${tone}`;
const SHADE_TOKEN = '--glyph-shade';

export interface DrawnStage {
	stage: ClassStage;
	paths: ReturnType<typeof svgPaths>;
	viewBox: string;
	/** Width over height of the picture. */
	aspect: number;
}

/**
 * The stage for a state at a stage width, with detail decided by the size it is shown at
 * (`pixels`, the stage's width in CSS pixels), as the website decides it.
 */
export function drawStage(state: ProductBrowserState, width: StageWidth, pixels: number): DrawnStage {
	const view =
		classView(HEAT_PUMP_CLASSES, state.classId) ??
		(classView(HEAT_PUMP_CLASSES, '') as NonNullable<ReturnType<typeof classView>>);
	const stage = classStage(view, LIBRARY, width, { pixels });
	return {
		stage,
		paths: svgPaths(layoutPose(stage.layout)),
		viewBox: stageViewBox(stage.box),
		aspect: stage.box[2] / stage.box[3],
	};
}

/**
 * The stage part-way from one drawn state to the next (unfold, collapse, travel): the website's
 * own transition (`layoutFrame`), its box eased the same way, so a View animates as the page does.
 */
export function stageFrame(from: DrawnStage, to: DrawnStage, t: number): DrawnStage {
	if (t >= 1) return to;
	const eased = t * t * (3 - 2 * t);
	const box = to.stage.box.map(
		(value, index) => from.stage.box[index] + (value - from.stage.box[index]) * eased,
	) as ClassStage['box'];
	return {
		stage: to.stage,
		paths: svgPaths(layoutFrame(from.stage.layout, to.stage.layout, t)),
		viewBox: stageViewBox(box),
		aspect: box[2] / box[3],
	};
}

const pathElement = (path: GlyphSvgPath, fill: string) =>
	`<path d="${path.d}"${path.opacity < 1 ? ` fill-opacity="${path.opacity}"` : ''} style="fill:${fill}"/>`;

/** The paths of a stage as SVG elements whose fills name design tokens (see the module doc). */
export function stageMarkup(drawn: DrawnStage, wash = 'var(--glyph-wash)'): string {
	return drawn.paths
		.map((path) =>
			pathElement(
				path,
				svgFill(path, (tone) => `var(${TONE_TOKEN(tone)})`, `var(${SHADE_TOKEN})`, wash),
			),
		)
		.join('');
}

/** A trail label, one word per line; a lone hyphenated word breaks after its last hyphen. */
function trailLines(label: string): string[] {
	const words = label.split(/\s+/).filter(Boolean);
	const hyphen = words.length === 1 ? label.lastIndexOf('-') : -1;
	return hyphen > 0 ? [label.slice(0, hyphen + 1), label.slice(hyphen + 1)] : words;
}

/** How a fixed picture resolves a token to a colour: the caller reads them from `app.css`. */
export type TokenColor = (token: string) => Srgb | undefined;

export type PictureTheme = 'light' | 'dark';

const escapeXml = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A standalone SVG image of a state. Colours are resolved through `color` — day or night tones
 * by `theme`, the wash being the stage's own colour — so the image needs no stylesheet, no
 * custom properties and no `color-mix()` from whatever renders it.
 */
export function pictureSvg(state: ProductBrowserState, color: TokenColor, theme: PictureTheme = 'light'): string {
	const drawn = drawStage(state, 'wide', 960);
	const night = theme === 'dark';
	const contextual = new Set<GlyphTone>(['ground', 'groundwater', 'wall', 'floor']);
	const fallback: Srgb = [0.5, 0.5, 0.5];
	const tone = (name: GlyphTone): Srgb =>
		color(contextual.has(name) ? `${TONE_TOKEN(name)}-${night ? 'night' : 'day'}` : TONE_TOKEN(name)) ?? fallback;
	const stageColor = color(`--glyph-stage-${theme}`) ?? (night ? [0.1, 0.1, 0.12] : [0.98, 0.98, 0.98]);
	const shade = color(SHADE_TOKEN) ?? [0.1, 0.1, 0.12];
	const ink = color(night ? '--glyph-casing' : '--glyph-trim') ?? (night ? [0.9, 0.9, 0.9] : [0.2, 0.2, 0.25]);

	const fill = (path: GlyphSvgPath): string => {
		const base = path.leaving
			? mixSrgb(tone(path.leaving.tone), path.leaving.percent, tone(path.tone))
			: tone(path.tone);
		const lit = path.light === 100 ? base : mixSrgb(base, path.light, shade);
		return srgbHex(path.wash === 0 ? lit : mixSrgb(stageColor, path.wash, lit));
	};

	const [x, y, w, h] = drawn.stage.box.map((value) => value * SVG_UNITS);
	const labelSize = Math.round(w / 46);
	const view = classView(HEAT_PUMP_CLASSES, state.classId);
	const labels = (view?.shown ?? [])
		.map((shown) => {
			const box = drawn.stage.shown.get(shown.id);
			if (!box) return '';
			const cx = x + ((box.left + box.width / 2) / 100) * w;
			const baseline = y + ((box.top + box.height) / 100) * h - labelSize * 0.6;
			return `<text x="${cx.toFixed(1)}" y="${baseline.toFixed(1)}" text-anchor="middle">${escapeXml(shown.label)}</text>`;
		})
		.join('');
	const trailSize = Math.round(labelSize * 0.8);
	const trailLabels = (view?.trail ?? [])
		.map((ancestor) => {
			const box = drawn.stage.trail.get(ancestor.id);
			if (!box) return '';
			// A trail step is narrow: one word per line, as the website's trail wraps it.
			const left = x + ((box.left + box.width * 0.52) / 100) * w;
			const lines = trailLines(ancestor.label);
			const lineHeight = trailSize * 1.2;
			const first =
				y + ((box.top + box.height / 2) / 100) * h + trailSize * 0.35 - ((lines.length - 1) * lineHeight) / 2;
			const spans = lines
				.map(
					(line, index) =>
						`<tspan x="${left.toFixed(1)}" dy="${index === 0 ? 0 : lineHeight.toFixed(1)}">${escapeXml(line)}</tspan>`,
				)
				.join('');
			return `<text y="${first.toFixed(1)}" font-size="${trailSize}">${spans}</text>`;
		})
		.join('');
	const title = view?.current?.label ?? 'Heat pump product classes';
	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${drawn.viewBox}" width="${Math.round(w)}" height="${Math.round(h)}" role="img" aria-label="${escapeXml(title)}">`,
		`<title>${escapeXml(title)} — v10r 3D Product Browser</title>`,
		`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${srgbHex(stageColor)}"/>`,
		drawn.paths.map((path) => pathElement(path, fill(path))).join(''),
		`<g font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="${labelSize}" fill="${srgbHex(ink)}">${labels}${trailLabels}</g>`,
		'</svg>',
	].join('');
}

/**
 * The lower-work variants: the pictures of the SVG drawing filled into one canvas, from its path data or straight from
 * the faces. They live here and nowhere else: a measurement, not a render backend of the library.
 */
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS, GLYPH_WASH_TOKEN } from '#lib/components/3d/glyphs/glyph-tone-tokens.ts';
import { facesOf } from '#lib/glyphs/glyph-faces.ts';
import { faceAppearance, GLYPH_LOOK } from '#lib/glyphs/glyph-look.ts';
import type { GlyphPose, PoseSolid } from '#lib/glyphs/glyph-pose.ts';
import { facesCamera, paintOrder, pictureX, pictureY } from '#lib/glyphs/isometric-projection.ts';
import { type GlyphSvgPath, SVG_UNITS, svgFill, svgPaths } from '#lib/glyphs/svg-backend.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';

type Filled = Pick<GlyphSvgPath, 'tone' | 'tint' | 'leaving' | 'light' | 'wash' | 'opacity'>;
type Outline = readonly Vec3[];

/** Rounded as the SVG drawing rounds, so that both state the same corners. */
const picture = (value: number) => Math.round(value * SVG_UNITS * 10) / 10;

const percent = (share: number) => Math.round(share * 100);

function filledAs(solid: PoseSolid, light: number, wash: number, opacity: number): Filled {
	const filled: Filled = { tone: solid.tone, light, wash, opacity };
	if (solid.tint && solid.tint.share > 0) filled.tint = { tone: solid.tint.tone, percent: percent(solid.tint.share) };
	if (solid.leaving && solid.leaving.share > 0 && solid.leaving.tone !== solid.tone)
		filled.leaving = { tone: solid.leaving.tone, percent: percent(solid.leaving.share) };
	return filled;
}

export class CanvasDrawing {
	#context: CanvasRenderingContext2D;
	#styles = getComputedStyle(document.documentElement);
	#tokens = new Map<string, string>();
	/** Each fill as the canvas states it back, so that a `color-mix()` is read once and not once per path. */
	#fills = new Map<string, CanvasRenderingContext2D['fillStyle']>();

	constructor(canvas: HTMLCanvasElement) {
		const context = canvas.getContext('2d');
		if (!context) throw new Error('no 2D context');
		this.#context = context;
	}

	drawPathData(pose: GlyphPose, viewBox: string, size: { width: number; height: number }) {
		this.#clear(viewBox, size);
		for (const path of svgPaths(pose)) {
			this.#fillWith(path);
			this.#context.fill(new Path2D(path.d));
		}
	}

	drawFaces(pose: GlyphPose, viewBox: string, size: { width: number; height: number }) {
		this.#clear(viewBox, size);
		const bySolid: { filled: Filled; outlines: Outline[] }[][] = pose.solids.map(() => []);
		for (const face of facesOf(pose, facesCamera)) {
			const { light, wash, opacity } = faceAppearance(face, GLYPH_LOOK);
			if (opacity <= 0) continue;
			const parts = bySolid[face.solid];
			const lit = parts.find(({ filled }) => filled.light === light);
			if (lit) lit.outlines.push(face.points);
			else parts.push({ filled: filledAs(pose.solids[face.solid], light, wash, opacity), outlines: [face.points] });
		}
		const context = this.#context;
		for (const index of paintOrder(pose).order)
			for (const { filled, outlines } of bySolid[index]) {
				this.#fillWith(filled);
				context.beginPath();
				for (const outline of outlines) {
					context.moveTo(picture(pictureX(outline[0])), picture(pictureY(outline[0])));
					for (let at = 1; at < outline.length; at++)
						context.lineTo(picture(pictureX(outline[at])), picture(pictureY(outline[at])));
					context.closePath();
				}
				context.fill();
			}
	}

	#token(name: string): string {
		const known = this.#tokens.get(name);
		if (known !== undefined) return known;
		const value = this.#styles.getPropertyValue(`--${name}`).trim();
		this.#tokens.set(name, value);
		return value;
	}

	#fillWith(path: Filled) {
		const { tone, tint, leaving, light, wash } = path;
		const name = `${tone}|${light}|${wash}|${tint?.tone}|${tint?.percent}|${leaving?.tone}|${leaving?.percent}`;
		let fill = this.#fills.get(name);
		if (fill === undefined) {
			this.#context.fillStyle = svgFill(
				path as GlyphSvgPath,
				(named) => this.#token(GLYPH_TONE_TOKENS[named]),
				this.#token(GLYPH_SHADE_TOKEN),
				this.#token(GLYPH_WASH_TOKEN),
			);
			fill = this.#context.fillStyle;
			this.#fills.set(name, fill);
		} else this.#context.fillStyle = fill;
		this.#context.globalAlpha = path.opacity;
	}

	#clear(viewBox: string, size: { width: number; height: number }) {
		const context = this.#context;
		const { canvas } = context;
		const [width, height] = [size.width * devicePixelRatio, size.height * devicePixelRatio];
		// Whole device pixels, shown at exactly that size: a canvas stretched by a fraction of one blurs every edge.
		const [across, down] = [Math.ceil(width), Math.ceil(height)];
		if (canvas.width !== across) {
			canvas.width = across;
			canvas.style.width = `${across / devicePixelRatio}px`;
		}
		if (canvas.height !== down) {
			canvas.height = down;
			canvas.style.height = `${down / devicePixelRatio}px`;
		}
		const [minX, minY, boxWidth, boxHeight] = viewBox.split(' ').map(Number);
		const scale = Math.min(width / boxWidth, height / boxHeight);
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.clearRect(0, 0, across, down);
		context.setTransform(
			scale,
			0,
			0,
			scale,
			(width - boxWidth * scale) / 2 - minX * scale,
			(height - boxHeight * scale) / 2 - minY * scale,
		);
	}
}

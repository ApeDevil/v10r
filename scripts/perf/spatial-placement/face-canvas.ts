/** The faces of a picture filled into a 2D canvas: the same commands on the page and in a worker. */
import { facesOf } from '#lib/glyphs/glyph-faces.ts';
import { faceAppearance, GLYPH_LOOK } from '#lib/glyphs/glyph-look.ts';
import { faceColor } from '#lib/glyphs/glyph-shading.ts';
import type { GlyphPalette } from '#lib/glyphs/glyph-vertices.ts';
import { facesCamera, paintOrder, pictureX, pictureY } from '#lib/glyphs/isometric-projection.ts';
import { SVG_UNITS } from '#lib/glyphs/svg-backend.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import type { Picture } from '../frame-bottleneck/unfold-pictures.ts';
import { type AnyCanvas, type CanvasScale, fitCanvas } from './picture-size.ts';

interface Part {
	fill: string;
	light: number;
	opacity: number;
	outlines: (readonly Vec3[])[];
}

const between = (a: Vec3, b: Vec3, share: number): Vec3 =>
	[0, 1, 2].map((channel) => a[channel] + (b[channel] - a[channel]) * share) as Vec3;

export class FaceCanvas {
	#canvas: AnyCanvas;
	#context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	#scale: CanvasScale;
	#palette: GlyphPalette;

	constructor(canvas: AnyCanvas, scale: CanvasScale, palette: GlyphPalette) {
		const context = canvas.getContext('2d') as CanvasRenderingContext2D | null;
		if (!context) throw new Error('no 2D context');
		this.#canvas = canvas;
		this.#context = context;
		this.#scale = scale;
		this.#palette = palette;
	}

	draw(picture: Picture): void {
		const { pose, viewBox } = picture;
		const { tones, shade, wash: surface } = this.#palette;
		const bySolid: Part[][] = pose.solids.map(() => []);
		for (const face of facesOf(pose, facesCamera)) {
			const { light, wash, opacity } = faceAppearance(face, GLYPH_LOOK);
			if (opacity <= 0) continue;
			const parts = bySolid[face.solid];
			const same = parts.find((part) => part.light === light);
			if (same) {
				same.outlines.push(face.points);
				continue;
			}
			const own = face.tint ? between(tones[face.tone], tones[face.tint.tone], face.tint.share) : tones[face.tone];
			const tone = face.leaving ? between(own, tones[face.leaving.tone], face.leaving.share) : own;
			const color = between(faceColor(tone, shade, light), surface, wash / 100);
			const fill = `rgb(${color.map((channel) => Math.round(channel * 255)).join(' ')})`;
			parts.push({ fill, light, opacity, outlines: [face.points] });
		}
		fitCanvas(this.#canvas, picture, this.#scale);
		const [x, y, width, height] = viewBox.split(' ').map(Number);
		const context = this.#context;
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
		const [across, down] = [this.#canvas.width / width, this.#canvas.height / height];
		context.setTransform(across, 0, 0, down, -x * across, -y * down);
		for (const index of paintOrder(pose).order)
			for (const { fill, opacity, outlines } of bySolid[index]) {
				context.fillStyle = fill;
				context.globalAlpha = opacity;
				context.beginPath();
				for (const outline of outlines) {
					context.moveTo(pictureX(outline[0]) * SVG_UNITS, pictureY(outline[0]) * SVG_UNITS);
					for (let at = 1; at < outline.length; at++)
						context.lineTo(pictureX(outline[at]) * SVG_UNITS, pictureY(outline[at]) * SVG_UNITS);
					context.closePath();
				}
				context.fill();
			}
	}
	dispose(): void {}
}

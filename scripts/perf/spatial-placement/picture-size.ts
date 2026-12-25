import type { Picture } from '../frame-bottleneck/unfold-pictures.ts';

/** The canvas ceiling of the library's phone stage: more device pixels than this cost heat, not sharpness. */
const MAX_PIXEL_RATIO = 1.5;

export interface CanvasScale {
	/** The picture's width in CSS pixels. */
	width: number;
	ratio: number;
	/** The same commands with one pixel to fill: what is left when something else fills the pixels. */
	onePixel: boolean;
}

export const canvasScale = (width: number, deviceRatio: number, onePixel: boolean): CanvasScale => ({
	width,
	ratio: Math.min(deviceRatio, MAX_PIXEL_RATIO),
	onePixel,
});

/** Device pixels of the canvas for this picture. The stage's height moves with the unfold, so this changes mid-motion. */
export function canvasPixels({ aspect }: Picture, { width, ratio, onePixel }: CanvasScale): [number, number] {
	if (onePixel) return [1, 1];
	return [Math.round(width * ratio), Math.max(1, Math.round((width / aspect) * ratio))];
}

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

export function fitCanvas(canvas: AnyCanvas, picture: Picture, scale: CanvasScale): void {
	const [width, height] = canvasPixels(picture, scale);
	if (canvas.width !== width) canvas.width = width;
	if (canvas.height !== height) canvas.height = height;
}

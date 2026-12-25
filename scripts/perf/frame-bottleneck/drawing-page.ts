/**
 * `no-drawing` computes every pose and its path data and shows none of it. `canvas-2d` fills the faces straight away,
 * `canvas-2d-path-data` goes through the same path data as the SVG drawing. `canvas-2d-one-pixel` gives the canvas the
 * same commands and one pixel to put them on: what is left when something other than the page fills the pixels.
 */
export const DRAWINGS = [
	'no-drawing',
	'svg',
	'svg-by-hand',
	'canvas-2d-path-data',
	'canvas-2d',
	'canvas-2d-one-pixel',
	'webgl',
] as const;
export type DrawingName = (typeof DRAWINGS)[number];

declare global {
	interface Window {
		drawingPage: {
			show: (t: number) => void;
			/** Unfolds and collapses `times` times, one picture per animation frame however long it takes. */
			unfold: (pictures: number, times: number) => Promise<void>;
		};
	}
}

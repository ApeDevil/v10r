import { type GlyphPalette, type GlyphVertices, glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { type GlyphSvgPath, svgPaths } from '#lib/glyphs/svg-backend.ts';
import type { StageWidth } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { nextTask } from '../compute-location/next-task.ts';
import { type Picture, unfoldPictures } from '../frame-bottleneck/unfold-pictures.ts';
import { FaceCanvas } from './face-canvas.ts';
import type { CanvasScale } from './picture-size.ts';
import { slowedBy } from './slowed.ts';
import { VertexDrawing } from './vertex-drawing.ts';

export interface WorkerStart {
	start: 'paths' | 'vertices' | 'gl' | '2d';
	stage: StageWidth;
	palette: GlyphPalette;
	scale: CanvasScale;
	slowdown: number;
	canvas?: OffscreenCanvas;
}
export interface PictureAsk {
	id: number;
	t: number;
	/** Arrays of an earlier answer, handed back so that no picture allocates new ones. */
	spare?: GlyphVertices;
}
export interface PictureAnswer {
	id: number;
	aspect: number;
	viewBox: string;
	workMs: number;
	graphicsBytes: number;
	paths?: GlyphSvgPath[];
	vertices?: GlyphVertices;
}

let work: ((picture: Picture, ask: PictureAsk) => Partial<PictureAnswer>) | undefined;
let pictureAt: (t: number) => Picture;
let slowdown = 1;
/** The page is held back by the pixels of the pictures before; a worker is not, and would report pictures nobody has seen. */
let pixelsFilled: () => Promise<void> = nextTask;

function starts({ start, stage, palette, scale, canvas }: WorkerStart): NonNullable<typeof work> {
	pictureAt = unfoldPictures(stage, scale.width);
	if (start === 'paths') return ({ pose }) => ({ paths: svgPaths(pose) });
	if (start === 'vertices')
		return ({ pose }, { spare }) => ({ vertices: glyphVertices(pose, palette, undefined, spare) });
	if (!canvas) throw new Error(`${start} draws in the worker and needs a canvas`);
	if (start === '2d') {
		const drawing = new FaceCanvas(canvas, scale, palette);
		return (picture) => {
			drawing.draw(picture);
			return {};
		};
	}
	const drawing = new VertexDrawing(canvas, scale);
	pixelsFilled = () => drawing.pixelsFilled();
	let vertices: GlyphVertices | undefined;
	return (picture) => {
		vertices = glyphVertices(picture.pose, palette, undefined, vertices);
		drawing.draw(picture, vertices);
		return { graphicsBytes: drawing.graphicsBytes };
	};
}

self.onmessage = async ({ data }: MessageEvent<WorkerStart | PictureAsk>) => {
	if ('start' in data) {
		slowdown = data.slowdown;
		work = slowedBy(slowdown, () => starts(data)).result;
		return;
	}
	const { result, ms } = slowedBy(slowdown, () => {
		const picture = pictureAt(data.t);
		return { aspect: picture.aspect, viewBox: picture.viewBox, graphicsBytes: 0, ...work?.(picture, data) };
	});
	if (!result.paths && !result.vertices) await pixelsFilled();
	const { vertices } = result;
	self.postMessage({ id: data.id, workMs: ms, ...result } satisfies PictureAnswer, {
		transfer: vertices ? [vertices.positions.buffer, vertices.colors.buffer] : [],
	});
};

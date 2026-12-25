<script lang="ts">
import { flushSync, tick } from 'svelte';
import { resolveCssColor } from '#lib/components/3d/css-color.ts';
import GlyphCanvas from '#lib/components/3d/glyphs/GlyphCanvas.svelte';
import GlyphSvg from '#lib/components/3d/glyphs/GlyphSvg.svelte';
import { GLYPH_SHADE_TOKEN, GLYPH_TONE_TOKENS, GLYPH_WASH_TOKEN } from '#lib/components/3d/glyphs/glyph-tone-tokens.ts';
import { GLYPH_TONES, glyphLibrary } from '#lib/glyphs/glyph-definition.ts';
import { type GlyphPalette, type GlyphVertices, glyphVertices } from '#lib/glyphs/glyph-vertices.ts';
import { type GlyphSvgPath, svgPaths } from '#lib/glyphs/svg-backend.ts';
import type { Vec3 } from '#lib/schemas/product-composition.ts';
import { classStage, NARROW_FROM, WIDE_FROM } from '#lib/showcases/3d/product-browser/class-stage.ts';
import { classView } from '#lib/showcases/3d/product-browser/class-view.ts';
import { HEAT_PUMP_GLYPHS } from '#lib/showcases/3d/product-browser/heat-pump-glyphs.ts';
import { HEAT_PUMP_CLASSES } from '#lib/showcases/3d/product-browser/heat-pump-taxonomy.ts';
import { nextTask } from '../compute-location/next-task.ts';
import { type Picture, unfoldPictures } from '../frame-bottleneck/unfold-pictures.ts';
import { type MovingPicture, pictureAt as movingPictureAt } from '../motion-work/moving-pictures.ts';
import EchoWorker from './echo.worker.ts?worker';
import { FaceCanvas } from './face-canvas.ts';
import { GpuFaceDrawing } from './gpu-face-drawing.ts';
import PathPicture from './PathPicture.svelte';
import type { PictureAnswer, PictureAsk, WorkerStart } from './picture.worker.ts';
import PictureWorker from './picture.worker.ts?worker';
import { canvasScale } from './picture-size.ts';
import type { ChangeReport, MotionReport, PassForm } from './placement-page.ts';
import {
	MOTION_MS,
	PICTURES,
	PLACEMENTS,
	usesCanvas,
	usesWorker,
	type Waiting,
	type WorkPlacement,
} from './placements.ts';
import { VertexDrawing } from './vertex-drawing.ts';

const query = new URLSearchParams(location.search);
const placement = (query.get('placement') ?? 'svg') as WorkPlacement;
const slowdown = Number(query.get('slowdown') ?? 1);
const { place, draws } = PLACEMENTS[placement];
if (query.has('dark')) document.documentElement.classList.add('dark');

const pixels = document.documentElement.clientWidth;
const stage = pixels >= WIDE_FROM ? 'wide' : pixels >= NARROW_FROM ? 'narrow' : 'slim';
const scale = canvasScale(pixels, devicePixelRatio, query.has('one-pixel'));
const pictureAt = unfoldPictures(stage, pixels);
const shippedAt = placement === 'svg' ? movingPictureAt('unfold', pixels) : undefined;

const channels = (token: string) => {
	const hex = resolveCssColor(token, '#000000');
	return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as Vec3;
};
const palette: GlyphPalette = {
	tones: Object.fromEntries(
		GLYPH_TONES.map((tone) => [tone, channels(GLYPH_TONE_TOKENS[tone])]),
	) as GlyphPalette['tones'],
	shade: channels(GLYPH_SHADE_TOKEN),
	wash: channels(GLYPH_WASH_TOKEN),
};

let started = $state(false);
let picture = $state.raw<Picture>(pictureAt(0));
let shipped = $state.raw<MovingPicture | undefined>(shippedAt?.(0));
let paths = $state.raw<GlyphSvgPath[]>([]);
let viewBox = $state('0 0 1 1');
let aspect = $state(1);
/** A canvas can be handed to a worker once, so a new worker needs a new canvas. */
let canvasNumber = $state(0);
let canvas = $state<HTMLCanvasElement>();

let worker: Worker | undefined;
let drawing: { dispose: () => void } | undefined;
let drawHere: ((next: Picture) => void) | undefined;
let vertexDrawing: VertexDrawing | undefined;
let spare: GlyphVertices | undefined;
let graphicsBytes = 0;
let lastId = 0;

const nextFrame = () => new Promise<number>(requestAnimationFrame);
/** Everything the page still does for this frame, style and paint included, comes before the next task. */
const handedOver = async () => {
	await nextFrame();
	await nextTask();
	return performance.now();
};

async function startWorker() {
	worker = new PictureWorker();
	const inWorker = draws === 'gl-in-worker' || draws === '2d-in-worker';
	const offscreen = inWorker ? canvas?.transferControlToOffscreen() : undefined;
	if (draws === 'gl') vertexDrawing ??= new VertexDrawing(canvas as HTMLCanvasElement, scale);
	const start = draws === 'elements' ? 'paths' : draws === 'gl' ? 'vertices' : draws === 'gl-in-worker' ? 'gl' : '2d';
	const message: WorkerStart = { start, stage, palette, scale, slowdown, canvas: offscreen };
	worker.postMessage(message, offscreen ? [offscreen] : []);
}

function startHere() {
	if (placement === 'nothing' || draws === 'elements' || draws === 'three') return;
	const element = canvas as HTMLCanvasElement;
	if (place === 'gpu') {
		const faces = new GpuFaceDrawing(element, scale, palette);
		drawing = faces;
		drawHere = (next) => {
			faces.draw(next);
			graphicsBytes = faces.graphicsBytes;
		};
	} else if (draws === 'gl') {
		const triangles = new VertexDrawing(element, scale);
		let vertices: GlyphVertices | undefined;
		drawing = triangles;
		drawHere = (next) => {
			vertices = glyphVertices(next.pose, palette, undefined, vertices);
			triangles.draw(next, vertices);
			graphicsBytes = triangles.graphicsBytes;
		};
	} else {
		const faces = new FaceCanvas(element, scale, palette);
		drawing = faces;
		drawHere = (next) => faces.draw(next);
	}
}

/** What the page does with an answer: nothing but its frame when the worker drew the picture itself. */
function take(answer: PictureAnswer) {
	flushSync(() => {
		aspect = answer.aspect;
		viewBox = answer.viewBox;
		if (answer.paths) paths = answer.paths;
	});
	graphicsBytes = Math.max(graphicsBytes, answer.graphicsBytes);
	if (!answer.vertices || !vertexDrawing) return;
	vertexDrawing.draw({ pose: { solids: [] }, viewBox: answer.viewBox, aspect: answer.aspect }, answer.vertices);
	graphicsBytes = vertexDrawing.graphicsBytes;
	spare = answer.vertices;
}

function ask(t: number): Promise<PictureAnswer> {
	const target = worker as Worker;
	const id = ++lastId;
	const message: PictureAsk = { id, t, spare };
	const given = spare;
	spare = undefined;
	return new Promise((resolve) => {
		const answered = ({ data }: MessageEvent<PictureAnswer>) => {
			if (data.id !== id) return;
			target.removeEventListener('message', answered);
			resolve(data);
		};
		target.addEventListener('message', answered);
		target.postMessage(message, given ? [given.positions.buffer, given.colors.buffer] : []);
	});
}

function drawNow(t: number) {
	if (placement === 'nothing') return;
	if (shippedAt) {
		const next = shippedAt(t);
		flushSync(() => {
			shipped = next;
			aspect = next.aspect;
		});
		return;
	}
	const next = pictureAt(t);
	flushSync(() => {
		picture = next;
		aspect = next.aspect;
		viewBox = next.viewBox;
	});
	drawHere?.(next);
}

/**
 * Resolves when the picture was handed over, with what a worker spent on it. `taken` is called as soon as the worker is
 * free again: the next picture need not wait for this one to reach the screen.
 */
async function show(t: number, taken = () => {}): Promise<{ at: number; workMs: number }> {
	if (!usesWorker(placement)) {
		drawNow(t);
		await nextTask();
		taken();
		return { at: performance.now(), workMs: 0 };
	}
	const answer = await ask(t);
	take(answer);
	taken();
	if (draws === 'gl-in-worker' || draws === '2d-in-worker') return { at: performance.now(), workMs: answer.workMs };
	return { at: await handedOver(), workMs: answer.workMs };
}

async function start() {
	const from = performance.now();
	started = true;
	await tick();
	if (usesWorker(placement)) await startWorker();
	else startHere();
	await show(0);
	return (await handedOver()) - from;
}

async function restart() {
	worker?.terminate();
	if (draws === 'gl-in-worker' || draws === '2d-in-worker') {
		canvasNumber++;
		await tick();
	}
	await startWorker();
}

/** Asks for the picture of now on every animation frame, at most one at a time, until the clock runs out. */
async function follow(tAt: (elapsed: number) => number, lasts: number, report: MotionReport): Promise<void> {
	const from = await nextFrame();
	let [lastFrame, lastPicture] = [from, performance.now()];
	let busy = false;
	let shown: Promise<void> | undefined;
	for (let now = from; now - from < lasts; now = await nextFrame()) {
		if (now !== from) report.frames.push(now - lastFrame);
		lastFrame = now;
		if (busy) continue;
		busy = true;
		const wished = performance.now();
		const taken = () => {
			busy = false;
		};
		shown = show(tAt(now - from), taken).then(({ at, workMs }) => {
			report.latencies.push(at - wished);
			report.gaps.push(at - lastPicture);
			report.workMs.push(workMs);
			report.pictures++;
			lastPicture = at;
		});
		if (!usesWorker(placement)) await shown;
	}
	await shown;
}

async function turnRound(waiting: Waiting): Promise<ChangeReport> {
	const half = MOTION_MS / 2;
	const from = await nextFrame();
	let changedAt = 0;
	let answered: number | undefined;
	let stale = 0;
	let waitingFor = 0;
	let shown: Promise<void> | undefined;
	for (let now = from; answered === undefined; now = await nextFrame()) {
		const turned = now - from >= half;
		if (turned && changedAt === 0) {
			changedAt = performance.now();
			if (waiting === 'restart' && usesWorker(placement)) {
				await restart();
				waitingFor = 0;
			}
		}
		if (waitingFor > 0 && waiting !== 'every-ask') continue;
		waitingFor++;
		const elapsed = now - from;
		const t = turned ? Math.max(0, 1 - elapsed / MOTION_MS) : elapsed / MOTION_MS;
		shown = show(t, () => waitingFor--).then(({ at }) => {
			if (turned) answered ??= at;
			else if (changedAt > 0) stale++;
		});
		if (!usesWorker(placement)) await shown;
	}
	await shown;
	return { answeredMs: answered - changedAt, stale };
}

const spin = (count: number) => {
	const from = performance.now();
	let sum = 0;
	for (let index = 0; index < count; index++) sum += Math.sqrt(index);
	return sum > 0 ? performance.now() - from : 0;
};

const once = <T>(target: Worker, message: unknown, give: Transferable[] = []): Promise<T> =>
	new Promise((resolve) => {
		target.addEventListener('message', ({ data }) => resolve(data), { once: true });
		target.postMessage(message, give);
	});

const passed: Record<PassForm, () => unknown> = {
	moment: () => 0.5,
	pose: () => pictureAt(0.5).pose,
	paths: () => svgPaths(pictureAt(0.5).pose),
	'vertices-copied': () => exactVertices(0.5),
	'vertices-transferred': () => exactVertices(0.5),
};
/** Without the spare room a growing buffer keeps, so that only the picture itself travels. */
function exactVertices(t: number): GlyphVertices {
	const made = glyphVertices(pictureAt(t).pose, palette);
	return {
		...made,
		positions: made.positions.slice(0, made.triangles * 9),
		colors: made.colors.slice(0, made.triangles * 12),
	};
}

window.placementPage = {
	start,
	show: async (t) => (await show(t)).at,
	async move(times) {
		const report: MotionReport = { latencies: [], gaps: [], frames: [], pictures: 0, workMs: [] };
		for (let time = 0; time < times; time++)
			for (const back of [false, true])
				await follow((elapsed) => (back ? 1 - elapsed / MOTION_MS : elapsed / MOTION_MS), MOTION_MS, report);
		return report;
	},
	turnRound,
	dispose() {
		worker?.terminate();
		drawing?.dispose();
		vertexDrawing?.dispose();
		worker = drawing = drawHere = vertexDrawing = spare = undefined;
		graphicsBytes = 0;
		flushSync(() => {
			started = false;
			paths = [];
		});
	},
	graphicsBytes: () => graphicsBytes,
	renderer() {
		const gl = document.createElement('canvas').getContext('webgl2');
		const names = gl?.getExtension('WEBGL_debug_renderer_info');
		return gl && names ? String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) : 'no WebGL 2';
	},
	async threadSpeeds() {
		const echo = new EchoWorker();
		const count = 5_000_000;
		await once(echo, { spin: count });
		spin(count);
		const page = spin(count);
		const { ms } = await once<{ ms: number }>(echo, { spin: count });
		echo.terminate();
		return { page, worker: ms };
	},
	async sameVertices() {
		let differing = 0;
		for (let index = 0; index <= PICTURES; index++) {
			const t = index / PICTURES;
			const { vertices } = await ask(t);
			const own = glyphVertices(pictureAt(t).pose, palette);
			const same = (a: Float32Array, b: Float32Array, length: number) =>
				a.subarray(0, length).every((value, at) => Object.is(value, b[at]));
			if (
				!vertices ||
				vertices.triangles !== own.triangles ||
				vertices.solidTriangles !== own.solidTriangles ||
				!same(vertices.positions, own.positions, own.triangles * 9) ||
				!same(vertices.colors, own.colors, own.triangles * 12)
			)
				differing++;
		}
		return { moments: PICTURES + 1, differing };
	},
	async pass(form, times) {
		const echo = new EchoWorker();
		const give = form === 'vertices-transferred';
		let value = passed[form]();
		for (let time = 0; time < times; time++) {
			const vertices = value as GlyphVertices;
			const back = await once<{ value: unknown }>(
				echo,
				{ value, give },
				give ? [vertices.positions.buffer, vertices.colors.buffer] : [],
			);
			value = back.value;
		}
		echo.terminate();
	},
	passBytes() {
		const vertices = exactVertices(0.5);
		const text = (value: unknown) => new Blob([JSON.stringify(value)]).size;
		const triangles = vertices.positions.byteLength + vertices.colors.byteLength;
		return {
			moment: 8,
			pose: text(passed.pose()),
			paths: text(passed.paths()),
			'vertices-copied': triangles,
			'vertices-transferred': triangles,
		};
	},
	sendLayout() {
		const view = classView(HEAT_PUMP_CLASSES, 'heat-pump/air-to-water');
		if (!view) throw new Error('no such class');
		try {
			structuredClone(classStage(view, glyphLibrary(HEAT_PUMP_GLYPHS), stage, { pixels }).layout);
			return 'sent';
		} catch (error) {
			return (error as Error).name;
		}
	},
};
</script>

<div class="frame" style:aspect-ratio={aspect}>
	{#if started}
		{#if shipped}
			<GlyphSvg pose={shipped.pose as never} viewBox={shipped.viewBox} />
		{:else if placement === 'svg-one-pose'}
			<GlyphSvg pose={picture.pose} viewBox={picture.viewBox} />
		{:else if placement === 'svg-worker-paths'}
			<PathPicture {paths} {viewBox} />
		{:else if placement === 'webgl'}
			<GlyphCanvas pose={picture.pose} viewBox={picture.viewBox} label="Unfold" maxPixelRatio={1.5} />
		{:else if usesCanvas(placement)}
			{#key canvasNumber}
				<canvas bind:this={canvas}></canvas>
			{/key}
		{/if}
	{/if}
</div>

<style>
	.frame {
		width: 100%;
		position: relative;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>

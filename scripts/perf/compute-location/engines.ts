import { boxBlur, grayscale } from '#lib/wasm/filters.ts';
import { loadKernel } from '#lib/wasm/index.ts';
import scalarUrl from './kernels.scalar.wasm?url';
import simdUrl from './kernels.simd.wasm?url';
import { slidingBlur } from './sliding-blur.ts';

export interface FilterJob {
	filter: 'grayscale' | 'blur';
	width: number;
	height: number;
	radius: number;
}

export type Pixels = Uint8ClampedArray<ArrayBuffer>;
export type RunJob = (source: Pixels, job: FilterJob) => Pixels;

export interface RawKernels {
	memory: WebAssembly.Memory;
	reserve(bytes: number): number;
	grayscale(pixels: number, bytes: number): void;
	sliding_blur(source: number, target: number, columns: number, width: number, height: number, radius: number): void;
}

export function runRawKernels(kernels: RawKernels): RunJob {
	let reserved = { bytes: 0, source: 0, target: 0, columns: 0 };
	return (source, { filter, width, height, radius }) => {
		const bytes = source.length;
		if (reserved.bytes !== bytes)
			reserved = {
				bytes,
				source: kernels.reserve(bytes),
				target: kernels.reserve(bytes),
				columns: kernels.reserve(width * 16),
			};
		new Uint8Array(kernels.memory.buffer, reserved.source, bytes).set(source);
		let result = reserved.source;
		if (filter === 'grayscale') kernels.grayscale(reserved.source, bytes);
		else {
			kernels.sliding_blur(reserved.source, reserved.target, reserved.columns, width, height, radius);
			result = reserved.target;
		}
		return new Uint8ClampedArray(kernels.memory.buffer, result, bytes).slice();
	};
}

const memories = new Set<WebAssembly.Memory>();
/** Chromium's memory measurement leaves linear memory out, so it is added up here. */
export const wasmBytesHeld = () => [...memories].reduce((sum, { buffer }) => sum + buffer.byteLength, 0);

async function rawKernels(url: string): Promise<RunJob> {
	const { instance } = await WebAssembly.instantiateStreaming(fetch(url));
	const kernels = instance.exports as unknown as RawKernels;
	memories.add(kernels.memory);
	return runRawKernels(kernels);
}

async function vendoredKernel(): Promise<RunJob> {
	const { mod, memory } = await loadKernel();
	memories.add(memory);
	let kernel: InstanceType<typeof mod.PixelKernel> | null = null;
	return (source, { filter, width, height, radius }) => {
		if (kernel?.byte_len() !== source.length) {
			kernel?.free();
			kernel = new mod.PixelKernel(width, height);
		}
		const pixels = () =>
			new Uint8ClampedArray(memory.buffer, (kernel as typeof kernel & object).pixels_ptr(), source.length);
		pixels().set(source);
		if (filter === 'grayscale') kernel.grayscale();
		else kernel.box_blur(radius);
		return pixels().slice();
	};
}

const plainJavaScript =
	(blur: typeof boxBlur): RunJob =>
	(source, { filter, width, height, radius }) => {
		if (filter === 'grayscale') {
			const result = source.slice();
			grayscale(result);
			return result;
		}
		const result = new Uint8ClampedArray(source.length);
		blur(source, result, width, height, radius);
		return result;
	};

/** The browser's own filters. They round differently, so the probe reports how far they are off instead of ranking them. */
async function canvasFilter(): Promise<RunJob> {
	return (source, { filter, width, height, radius }) => {
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d', { willReadFrequently: true });
		if (!context) throw new Error('no 2d context');
		const input = new OffscreenCanvas(width, height);
		input.getContext('2d')?.putImageData(new ImageData(source, width, height), 0, 0);
		if (filter === 'grayscale') context.filter = 'grayscale(1)';
		else {
			const order = 2 * radius + 1;
			const holder = document.getElementById('box') ?? document.body.appendChild(document.createElement('div'));
			holder.id = 'box';
			holder.innerHTML = `<svg width="0" height="0"><filter id="box-${radius}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feConvolveMatrix order="${order}" kernelMatrix="${'1 '.repeat(order * order).trim()}" divisor="${order * order}" edgeMode="duplicate"/></filter></svg>`;
			context.filter = `url(#box-${radius})`;
		}
		context.drawImage(input, 0, 0);
		return context.getImageData(0, 0, width, height).data as Pixels;
	};
}

export const ENGINES = {
	'js-direct': async () => plainJavaScript(boxBlur),
	'js-sliding': async () => plainJavaScript(slidingBlur),
	'wasm-direct': vendoredKernel,
	'wasm-sliding': () => rawKernels(scalarUrl),
	'wasm-sliding-simd': () => rawKernels(simdUrl),
	'canvas-filter': canvasFilter,
} satisfies Record<string, () => Promise<RunJob>>;

export type EngineName = keyof typeof ENGINES;

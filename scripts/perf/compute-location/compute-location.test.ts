import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { boxBlur, grayscale } from '#lib/wasm/filters.ts';
import { type RawKernels, runRawKernels } from './engines.ts';
import { slidingBlur, slidingBlurInBands } from './sliding-blur.ts';

const fileAt = (name: string) => readFile(new URL(name, import.meta.url));

function noise(width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
	const pixels = new Uint8ClampedArray(width * height * 4);
	let seed = 0x2f6e2b1;
	for (let i = 0; i < pixels.length; i++) {
		seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) | 0;
		pixels[i] = seed >>> 24;
	}
	return pixels;
}

const SHAPES = [
	[1, 1, 0],
	[1, 9, 3],
	[9, 1, 3],
	[3, 2, 7],
	[31, 17, 1],
	[40, 33, 7],
	[64, 65, 16],
];

function direct(source: Uint8ClampedArray, width: number, height: number, radius: number) {
	const target = new Uint8ClampedArray(source.length);
	boxBlur(source, target, width, height, radius);
	return target;
}

describe('every compared engine draws the picture of the vendored twin', () => {
	it.each(SHAPES)('running sums in JavaScript, %i x %i, radius %i', (width, height, radius) => {
		const source = noise(width, height);
		const whole = new Uint8ClampedArray(source.length);
		slidingBlur(source, whole, width, height, radius);
		expect(whole).toEqual(direct(source, width, height, radius));

		const banded = new Uint8ClampedArray(source.length);
		const pauses = [...slidingBlurInBands(source, banded, width, height, radius, 5)].length;
		expect(banded).toEqual(whole);
		expect(pauses).toBe(Math.ceil(height / 5) - 1);
	});

	it.each(['scalar', 'simd'])('running sums and grayscale in WebAssembly, %s', async (variant) => {
		const { instance } = await WebAssembly.instantiate(await fileAt(`kernels.${variant}.wasm`));
		const run = runRawKernels(instance.exports as unknown as RawKernels);
		for (const [width, height, radius] of SHAPES) {
			const source = noise(width, height);
			expect(run(source, { filter: 'blur', width, height, radius })).toEqual(direct(source, width, height, radius));
			const gray = source.slice();
			grayscale(gray);
			expect(run(source, { filter: 'grayscale', width, height, radius })).toEqual(gray);
		}
	});

	it('the committed kernels belong to the committed source', async () => {
		const lines = (await fileAt('kernels.sha256')).toString().trim().split('\n');
		expect(lines).toHaveLength(3);
		for (const line of lines) {
			const [hash, name] = line.split(/\s+/);
			expect(
				createHash('sha256')
					.update(await fileAt(name))
					.digest('hex'),
				name,
			).toBe(hash);
		}
	});
});

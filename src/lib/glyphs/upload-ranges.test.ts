import { describe, expect, it } from 'vitest';
import { addUploadRanges } from './upload-ranges.ts';

const target = (array: Float32Array) => ({
	array,
	ranges: [] as { start: number; count: number }[],
	needsUpdate: false,
	addUpdateRange(start: number, count: number) {
		this.ranges.push({ start, count });
	},
});

const firstDifference = (frame: number, actual: Float32Array, expected: Float32Array, length: number) => {
	for (let at = 0; at < length; at++) {
		if (!Object.is(actual[at], expected[at])) return { frame, at, actual: actual[at], expected: expected[at] };
	}
	return undefined;
};

describe('addUploadRanges', () => {
	it('marks nothing and requests no upload when the frame wrote what the buffer holds', () => {
		const held = target(Float32Array.from([1, 2, 3, 4]));
		addUploadRanges(held, Float32Array.from([1, 2, 3, 4]), 4);
		expect(held.ranges).toEqual([]);
		expect(held.needsUpdate).toBe(false);
	});

	it('looks only at the range the frame draws', () => {
		const held = target(new Float32Array(8));
		addUploadRanges(held, Float32Array.from([0, 0, 0, 0, 9, 9, 9, 9]), 4);
		expect(held.ranges).toEqual([]);
		expect(held.array[4]).toBe(0);
	});

	it('merges changes closer than the gap and keeps distant ones apart', () => {
		const held = target(new Float32Array(400));
		const next = new Float32Array(400);
		for (const at of [10, 11, 20, 300]) next[at] = 1;
		addUploadRanges(held, next, 400, 64);
		expect(held.ranges).toEqual([
			{ start: 10, count: 11 },
			{ start: 300, count: 1 },
		]);
		expect(held.needsUpdate).toBe(true);
	});

	it('keeps a change exactly the gap past the last one apart', () => {
		const held = target(new Float32Array(20));
		const next = new Float32Array(20);
		next[0] = 1;
		next[11] = 1;
		addUploadRanges(held, next, 20, 10);
		expect(held.ranges).toEqual([
			{ start: 0, count: 1 },
			{ start: 11, count: 1 },
		]);
	});

	it('leaves a buffer fed only its ranges equal to every frame written, over a long random run', () => {
		let seed = 7;
		const random = () => {
			seed = (seed * 1103515245 + 12345) % 2 ** 31;
			return seed / 2 ** 31;
		};
		const size = 5_000;
		const next = new Float32Array(size);
		const held = target(new Float32Array(size));
		const gpu = new Float32Array(size);
		for (let frame = 0; frame < 300; frame++) {
			const length = Math.floor(size * (0.5 + random() / 2));
			const changes = Math.floor(random() * 40);
			for (let change = 0; change < changes; change++) {
				const start = Math.floor(random() * length);
				const run = Math.floor(random() * 200);
				for (let at = start; at < Math.min(length, start + run); at++) next[at] = random();
			}
			held.ranges = [];
			addUploadRanges(held, next, length, 64);
			for (const { start, count } of held.ranges) gpu.set(held.array.subarray(start, start + count), start);
			expect(firstDifference(frame, gpu, next, length)).toBeUndefined();
			expect(firstDifference(frame, held.array, next, length)).toBeUndefined();
		}
	});
});

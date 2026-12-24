import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { compareBoundaryLanes } from './boundary-bench';
import type { Kernel } from './index';

let kernel: Kernel;

beforeAll(async () => {
	const mod = await import('./kernel/kernel.js');
	const module = await WebAssembly.compile(await readFile(new URL('./kernel/kernel_bg.wasm', import.meta.url)));
	const out = await mod.default({ module_or_path: module });
	kernel = { mod, memory: out.memory };
});

describe('compareBoundaryLanes', () => {
	it('gives every lane the same work: three timings, one checksum', () => {
		const lanes = compareBoundaryLanes(kernel, 4096);
		expect(lanes.map((lane) => lane.key)).toEqual(['js', 'copied', 'resident']);
		expect(new Set(lanes.map((lane) => lane.checksum)).size).toBe(1);
		for (const lane of lanes) expect(lane.median).toBeGreaterThanOrEqual(0);
	});

	it('reads the resident lane from live memory after the copied lane has grown it', () => {
		const grown = 4_000_000;
		const before = kernel.memory.buffer.byteLength;
		const lanes = compareBoundaryLanes(kernel, grown);
		expect(kernel.memory.buffer.byteLength).toBeGreaterThan(before);
		expect(new Set(lanes.map((lane) => lane.checksum)).size).toBe(1);
	});
});

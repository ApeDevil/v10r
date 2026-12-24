/**
 * One multiply per element over a million floats, in three lanes: plain JS, wasm whose
 * `&[f32]` argument is copied across the boundary every call, and wasm with the data resident
 * in linear memory. The copied lane losing to plain JS is the exhibit; do not "fix" it.
 */
import { median } from './bench';
import { checksum, makeFloatData, scaleInPlace } from './filters';
import type { Kernel } from './index';

const FLOATS = 1_000_000;
const WARMUP = 3;
/** A multiple of three, so every lane runs in every position equally often. */
const ROUNDS = 9;
const FACTOR = 1.5;

export type BoundaryLane = 'js' | 'copied' | 'resident';

export interface BoundaryLaneReport {
	key: BoundaryLane;
	median: number;
	checksum: string;
}

const ROTATIONS: BoundaryLane[][] = [
	['js', 'copied', 'resident'],
	['copied', 'resident', 'js'],
	['resident', 'js', 'copied'],
];

const checksumFloats = (data: Float32Array) => checksum(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));

export function compareBoundaryLanes({ mod, memory }: Kernel, floats = FLOATS): BoundaryLaneReport[] {
	const resident = new mod.FloatKernel(floats);
	const residentView = () => new Float32Array(memory.buffer, resident.ptr(), floats);
	try {
		const jsData = makeFloatData(floats);
		let copiedData = makeFloatData(floats);
		residentView().set(jsData);

		const lanes: Record<BoundaryLane, () => void> = {
			js: () => scaleInPlace(jsData, FACTOR),
			copied: () => {
				copiedData = mod.scale_copied(copiedData, FACTOR);
			},
			resident: () => resident.scale(FACTOR),
		};
		const times: Record<BoundaryLane, number[]> = { js: [], copied: [], resident: [] };
		for (let round = 0; round < WARMUP + ROUNDS; round++) {
			for (const key of ROTATIONS[round % ROTATIONS.length]) {
				const started = performance.now();
				lanes[key]();
				const elapsed = performance.now() - started;
				if (round >= WARMUP) times[key].push(elapsed);
			}
		}

		return [
			{ key: 'js', median: median(times.js), checksum: checksumFloats(jsData) },
			{ key: 'copied', median: median(times.copied), checksum: checksumFloats(copiedData) },
			{ key: 'resident', median: median(times.resident), checksum: checksumFloats(residentView()) },
		];
	} finally {
		resident.free();
	}
}

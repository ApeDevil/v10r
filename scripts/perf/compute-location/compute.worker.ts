import { ENGINES, type EngineName, type FilterJob, type Pixels, type RunJob, wasmBytesHeld } from './engines.ts';
import { nextTask } from './next-task.ts';
import { slidingBlurInBands } from './sliding-blur.ts';

export interface WorkerAsk {
	id: number;
	engine: EngineName;
	job: FilterJob;
	pixels: Pixels;
	rowsPerBand?: number;
}
export type WorkerAnswer = { id: number; pixels: Pixels; wasmBytes: number } | { id: number; stopped: true };

const loaded = new Map<EngineName, Promise<RunJob>>();
let newest = 0;

self.onmessage = async ({ data }: MessageEvent<WorkerAsk>) => {
	const { id, engine, job, pixels, rowsPerBand } = data;
	newest = id;
	let result: Pixels;
	if (rowsPerBand) {
		result = new Uint8ClampedArray(pixels.length);
		for (const _band of slidingBlurInBands(pixels, result, job.width, job.height, job.radius, rowsPerBand)) {
			await nextTask();
			if (newest !== id) {
				self.postMessage({ id, stopped: true } satisfies WorkerAnswer);
				return;
			}
		}
	} else {
		if (!loaded.has(engine)) loaded.set(engine, ENGINES[engine]());
		result = (await (loaded.get(engine) as Promise<RunJob>))(pixels, job);
	}
	self.postMessage({ id, pixels: result, wasmBytes: wasmBytesHeld() } satisfies WorkerAnswer, {
		transfer: [result.buffer],
	});
};

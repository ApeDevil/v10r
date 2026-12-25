import { makeTestImage } from '#lib/wasm/filters.ts';
import type { WorkerAnswer, WorkerAsk } from './compute.worker.ts';
import ComputeWorker from './compute.worker.ts?worker';
import { ENGINES, type EngineName, type FilterJob, type Pixels, type RunJob, wasmBytesHeld } from './engines.ts';
import { nextTask } from './next-task.ts';
import { slidingBlurInBands } from './sliding-blur.ts';

export type Place = 'main' | 'worker-copy' | 'worker-transfer';
export type Stop = 'main-whole' | 'main-bands' | 'worker-queue' | 'worker-terminate' | 'worker-bands';

const loaded = new Map<EngineName, Promise<RunJob>>();
let worker: Worker | null = null;
let lastId = 0;
let source: Pixels = new Uint8ClampedArray(0);
let reference: Pixels = source;
let spare: Pixels | null = null;
let workerWasmBytes = 0;

function ask(message: Omit<WorkerAsk, 'id'>, giveAway = false): Promise<WorkerAnswer> {
	worker ??= new ComputeWorker();
	const target = worker;
	const id = ++lastId;
	return new Promise((resolve, reject) => {
		const answered = ({ data }: MessageEvent<WorkerAnswer>) => {
			if (data.id !== id) return;
			target.removeEventListener('message', answered);
			resolve(data);
		};
		target.addEventListener('message', answered);
		target.addEventListener('error', reject, { once: true });
		target.postMessage({ ...message, id } satisfies WorkerAsk, giveAway ? [message.pixels.buffer] : []);
	});
}

async function compute(place: Place, engine: EngineName, job: FilterJob, input: Pixels): Promise<Pixels> {
	if (place !== 'main') {
		const answer = await ask({ engine, job, pixels: input }, place === 'worker-transfer');
		if ('stopped' in answer) throw new Error('nobody stopped this job');
		workerWasmBytes = answer.wasmBytes;
		return answer.pixels;
	}
	if (!loaded.has(engine)) loaded.set(engine, ENGINES[engine]());
	return (await (loaded.get(engine) as Promise<RunJob>))(input, job);
}

function difference(result: Pixels): { bytes: number; largest: number } {
	if (result.length !== reference.length) throw new Error(`${result.length} bytes instead of ${reference.length}`);
	let bytes = 0;
	let largest = 0;
	for (let i = 0; i < result.length; i++) {
		const off = Math.abs(result[i] - reference[i]);
		if (off > 0) bytes++;
		if (off > largest) largest = off;
	}
	return { bytes, largest };
}

const lab = {
	paint(job: FilterJob) {
		source = makeTestImage(job.width, job.height);
	},
	async prepare(job: FilterJob, referenceEngine: EngineName = 'js-direct') {
		lab.paint(job);
		reference = (await ENGINES[referenceEngine]())(source, job);
	},
	/** A picture to give away; made before the clock and the task counter are read. */
	layOut(place: Place) {
		spare = place === 'worker-transfer' ? source.slice() : null;
	},
	async once(place: Place, engine: EngineName, job: FilterJob) {
		const input = place === 'worker-transfer' ? (spare ?? source.slice()) : source;
		spare = null;
		const started = performance.now();
		const result = await compute(place, engine, job, input);
		const ms = performance.now() - started;
		return { ms, result };
	},
	async measured(place: Place, engine: EngineName, job: FilterJob) {
		return (await lab.once(place, engine, job)).ms;
	},
	async compared(place: Place, engine: EngineName, job: FilterJob) {
		return difference((await lab.once(place, engine, job)).result);
	},
	/** Starts a job, wants it gone `after` ms later and asks for another: when was that noticed, and when was the new picture there? */
	async superseded(stop: Stop, engine: EngineName, job: FilterJob, after: number) {
		let current = 0;
		const inBands = async () => {
			const mine = ++current;
			const result = new Uint8ClampedArray(source.length);
			let slice = performance.now();
			for (const _band of slidingBlurInBands(source, result, job.width, job.height, job.radius, 16)) {
				if (performance.now() - slice < 8) continue;
				await nextTask();
				if (mine !== current) return null;
				slice = performance.now();
			}
			return result;
		};
		const start = (): Promise<unknown> => {
			if (stop === 'main-whole') return compute('main', engine, job, source);
			if (stop === 'main-bands') return inBands();
			if (stop === 'worker-bands') return ask({ engine, job, pixels: source, rowsPerBand: 64 });
			return ask({ engine, job, pixels: source });
		};
		const wanted = performance.now() + after;
		const click = new Promise<void>((resume) => setTimeout(resume, after));
		void start();
		await click;
		const noticed = performance.now();
		if (stop === 'worker-terminate') {
			worker?.terminate();
			worker = null;
		}
		const answer = (await start()) as Pixels | { pixels: Pixels };
		const answered = performance.now();
		const wrong = difference('pixels' in answer ? answer.pixels : answer).bytes;
		return { noticedMs: noticed - wanted, answeredMs: answered - wanted, wrong };
	},
	async memory() {
		type Measured = { breakdown: { bytes: number; types: string[]; attribution: { scope: string }[] }[] };
		const { breakdown } = await (
			performance as unknown as { measureUserAgentSpecificMemory(): Promise<Measured> }
		).measureUserAgentSpecificMemory();
		const bytes = { page: 0, worker: 0 };
		for (const part of breakdown)
			bytes[part.attribution[0]?.scope === 'DedicatedWorkerGlobalScope' ? 'worker' : 'page'] += part.bytes;
		return { ...bytes, wasm: wasmBytesHeld() + workerWasmBytes };
	},
	dropPictures() {
		source = reference = new Uint8ClampedArray(0);
	},
	stopWorker() {
		worker?.terminate();
		worker = null;
		workerWasmBytes = 0;
	},
	nothing: async () => 0,
};

export type Lab = typeof lab;
declare global {
	interface Window {
		lab: Lab;
	}
}
window.lab = lab;

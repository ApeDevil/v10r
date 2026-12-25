interface ExportJob {
	owner: string;
	document: string;
	revision: number;
	options: object;
}
type Render = (job: ExportJob, signal: AbortSignal) => Promise<Uint8Array>;

interface Run {
	result: Promise<Uint8Array>;
	waiting: number;
	stop: AbortController;
}

export class BusyError extends Error {
	readonly kind = 'busy';
}

function canonical(value: unknown): string {
	if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
	if (Array.isArray(value)) return `[${value.map(canonical).join()}]`;
	const entries = Object.entries(value).filter(([, part]) => part !== undefined);
	entries.sort(([one], [other]) => (one < other ? -1 : 1));
	return `{${entries.map(([name, part]) => `${JSON.stringify(name)}:${canonical(part)}`).join()}}`;
}

export function openExports({ maxRunning, render }: { maxRunning: number; render: Render }) {
	if (!(maxRunning >= 1)) throw new RangeError('maxRunning must be at least 1');
	const joinable = new Map<string, Run>();
	let running = 0;

	function start(key: string, job: ExportJob): Run {
		const { promise: result, resolve } = Promise.withResolvers<Uint8Array>();
		const run: Run = { result, waiting: 0, stop: new AbortController() };
		joinable.set(key, run);
		running++;
		const work = (async () => render(structuredClone(job), run.stop.signal))();
		const end = () => {
			running--;
			if (joinable.get(key) === run) joinable.delete(key);
		};
		work.then(end, end);
		resolve(work);
		result.catch(() => {});
		return run;
	}

	return {
		get running() {
			return running;
		},
		request(job: ExportJob, signal?: AbortSignal): Promise<Uint8Array> {
			if (signal?.aborted) return Promise.reject(signal.reason);
			const key = canonical([job.owner, job.document, job.revision, job.options]);
			let run = joinable.get(key);
			if (!run && running >= maxRunning) return Promise.reject(new BusyError(`${maxRunning} renderings are running`));
			run ??= start(key, job);
			const joined = run;
			joined.waiting++;
			if (!signal) return joined.result;
			return new Promise((resolve, reject) => {
				const leave = () => {
					reject(signal.reason);
					if (--joined.waiting > 0 || joinable.get(key) !== joined) return;
					joinable.delete(key);
					joined.stop.abort(signal.reason);
				};
				signal.addEventListener('abort', leave, { once: true });
				joined.result.finally(() => signal.removeEventListener('abort', leave)).then(resolve, reject);
			});
		},
	};
}

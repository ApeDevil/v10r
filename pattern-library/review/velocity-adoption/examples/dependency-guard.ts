export interface VendorLimits {
	maxRunning: number;
	maxWaiting: number;
	failuresToStop: number;
	withinMs: number;
	stopForMs: number;
}
export interface CallOptions {
	importance: 'needed' | 'optional';
	repeatable?: boolean;
	attempts?: number;
	attemptMs?: number;
	keepMs?: number;
}
type Refusal = 'late' | 'busy' | 'shed' | 'stopped';
type Work<T> = (signal: AbortSignal, attempt: number) => Promise<T>;

export class GuardError extends Error {
	constructor(readonly kind: Refusal) {
		super(`The call was given up: ${kind}`);
	}
}

const FIRST_PAUSE_MS = 100;
const LONGEST_PAUSE_MS = 2000;

function openPlaces({ maxRunning, maxWaiting }: VendorLimits) {
	const line: (() => void)[] = [];
	let running = 0;
	const leave = () => {
		const next = line.shift();
		if (next) next();
		else running--;
	};
	return {
		get load() {
			return (running + line.length) / (maxRunning + maxWaiting);
		},
		leave,
		async enter(patienceMs: number): Promise<void> {
			if (running < maxRunning) {
				running++;
				return;
			}
			if (line.length >= maxWaiting) throw new GuardError('busy');
			const { promise, resolve, reject } = Promise.withResolvers<void>();
			line.push(resolve);
			const timer = setTimeout(() => {
				const place = line.indexOf(resolve);
				if (place < 0) return;
				line.splice(place, 1);
				reject(new GuardError('late'));
			}, patienceMs);
			await promise.finally(() => clearTimeout(timer));
		},
	};
}

function openVendor(limits: VendorLimits) {
	let failures: number[] = [];
	let stoppedUntil = 0;
	return {
		places: openPlaces(limits),
		get stopped() {
			return performance.now() < stoppedUntil;
		},
		succeeded() {
			failures = [];
		},
		failed(error: unknown) {
			const { retryAfterMs, callerFault } = (error ?? {}) as { retryAfterMs?: number; callerFault?: boolean };
			if (callerFault) return;
			const now = performance.now();
			if (typeof retryAfterMs === 'number') stoppedUntil = Math.max(stoppedUntil, now + retryAfterMs);
			failures = [...failures.filter((at) => now - at < limits.withinMs), now];
			if (failures.length < limits.failuresToStop) return;
			stoppedUntil = Math.max(stoppedUntil, now + limits.stopForMs);
			failures = [];
		},
	};
}

export function openGuard({ vendors }: { vendors: Record<string, VendorLimits> }) {
	const opened = new Map(Object.entries(vendors).map(([name, limits]) => [name, openVendor(limits)]));

	return {
		start(totalMs: number) {
			const endsAt = performance.now() + totalMs;
			const remainingMs = () => Math.max(0, endsAt - performance.now());

			async function attemptOnce<T>(
				vendor: ReturnType<typeof openVendor>,
				work: Work<T>,
				attempt: number,
				options: CallOptions,
			) {
				const left = () => remainingMs() - (options.keepMs ?? 0);
				if (left() <= 0) throw new GuardError('late');
				if (vendor.stopped) throw new GuardError('stopped');
				if (options.importance === 'optional' && vendor.places.load > 0.5) throw new GuardError('shed');
				await vendor.places.enter(left());
				if (left() <= 0 || vendor.stopped) {
					vendor.places.leave();
					throw new GuardError(vendor.stopped ? 'stopped' : 'late');
				}
				const stop = new AbortController();
				const running = (async () => work(stop.signal, attempt))();
				const { promise: late, reject } = Promise.withResolvers<never>();
				const patience = Math.min(left(), options.attemptMs ?? Number.POSITIVE_INFINITY);
				const timer = setTimeout(() => {
					const error = new GuardError('late');
					stop.abort(error);
					reject(error);
				}, Math.ceil(patience));
				try {
					const answer = await Promise.race([running, late]);
					vendor.succeeded();
					return answer;
				} catch (error) {
					vendor.failed(error);
					throw error;
				} finally {
					clearTimeout(timer);
					running.then(vendor.places.leave, vendor.places.leave);
				}
			}

			return {
				remainingMs,
				async call<T>(name: string, work: Work<T>, options: CallOptions): Promise<T> {
					const vendor = opened.get(name);
					if (!vendor) throw new Error(`Unknown vendor ${name}`);
					const attempts = options.repeatable ? (options.attempts ?? 1) : 1;
					for (let attempt = 0; ; attempt++) {
						try {
							return await attemptOnce(vendor, work, attempt, options);
						} catch (error) {
							const refused = error instanceof GuardError && error.kind !== 'late';
							const fault = (error as { callerFault?: boolean } | null)?.callerFault;
							if (refused || fault || vendor.stopped || attempt + 1 >= attempts) throw error;
							const pause = Math.random() * Math.min(LONGEST_PAUSE_MS, FIRST_PAUSE_MS * 2 ** attempt);
							if (pause >= remainingMs() - (options.keepMs ?? 0)) throw error;
							await new Promise((done) => setTimeout(done, pause));
						}
					}
				},
			};
		},
	};
}

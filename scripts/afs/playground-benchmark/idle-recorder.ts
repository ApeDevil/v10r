export interface IdleReading {
	timersCreated: number;
	timerFires: number;
	frames: number;
	observerCallbacks: number;
	stacks: string[];
}

export const IDLE_RECORDER = () => {
	const counts = { timersCreated: 0, timerFires: 0, frames: 0, observerCallbacks: 0 };
	const stacks: string[] = [];
	const recorder = {
		capture: false,
		read: () => ({ ...counts, stacks: stacks.splice(0) }),
	};
	(globalThis as unknown as { __afsIdle: typeof recorder }).__afsIdle = recorder;
	const origin = () => (new Error().stack ?? '').split('\n').slice(2, 9).join('\n');
	const fired = (kind: string, created: string) => {
		if (recorder.capture && stacks.length < 400) stacks.push(`${kind}\n${created}`);
	};
	const wrapTimer = <T extends typeof setTimeout | typeof setInterval>(native: T, kind: string): T =>
		((handler: TimerHandler, ...rest: unknown[]) => {
			counts.timersCreated += 1;
			if (typeof handler !== 'function') return (native as typeof setTimeout)(handler, ...(rest as [number]));
			const created = origin();
			return (native as typeof setTimeout)(
				(...args: unknown[]) => {
					counts.timerFires += 1;
					fired(kind, created);
					return handler(...args);
				},
				...(rest as [number]),
			);
		}) as unknown as T;
	window.setTimeout = wrapTimer(window.setTimeout, 'timeout');
	window.setInterval = wrapTimer(window.setInterval, 'interval');
	const nativeFrame = window.requestAnimationFrame;
	window.requestAnimationFrame = (callback) => {
		const created = origin();
		return nativeFrame((time) => {
			counts.frames += 1;
			fired('frame', created);
			callback(time);
		});
	};
	for (const name of ['ResizeObserver', 'IntersectionObserver', 'MutationObserver'] as const) {
		const Native = window[name] as unknown as new (callback: (...args: unknown[]) => void, options?: unknown) => object;
		(window as unknown as Record<string, unknown>)[name] = class extends Native {
			constructor(callback: (...args: unknown[]) => void, options?: unknown) {
				const created = origin();
				super((...args: unknown[]) => {
					counts.observerCallbacks += 1;
					fired(name, created);
					callback(...args);
				}, options);
			}
		};
	}
};

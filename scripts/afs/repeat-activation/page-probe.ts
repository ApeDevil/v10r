export interface ActivationSample {
	unit: 'panel' | 'tool';
	cycle: number;
	codeMs: number;
	mountMs: number;
	shownMs: number;
	drawnMs: number;
	framesBeforeMount: number;
	scanMs: number;
	resourceEntries: number;
}

export interface SwitchSample {
	cycle: number;
	shownMs: number;
}

export interface ActivationMoments {
	requestedAt: number;
	pressedAt: number;
	settledAt: number;
	mountedAt: number;
	shownAt: number;
	drawnAt: number;
	framesBeforeMount: number;
	scanMs: number;
	resourceEntries: number;
}

function installProbe() {
	interface LoggedEvent {
		at: number;
		type: string;
		unit: { id: string; kind: string };
	}
	interface Log {
		snapshot(): LoggedEvent[];
		subscribe(listener: (event: LoggedEvent) => void): () => void;
	}
	const log = () => (globalThis as unknown as { __afsSupplyLog?: Log }).__afsSupplyLog;
	const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
	const until = async (check: () => unknown) => {
		for (let waited = 0; waited < 30_000; waited += 10) {
			if (check()) return;
			await sleep(10);
		}
		throw new Error(`gave up waiting: ${check}`);
	};
	let scanMs = 0;
	let resourceEntries = 0;
	let hidden = false;
	let pressedAt = 0;
	addEventListener('pointerdown', () => (pressedAt = performance.now()), { capture: true });
	const read = Performance.prototype.getEntriesByType;
	Performance.prototype.getEntriesByType = function (type: string) {
		if (type !== 'resource') return read.call(this, type);
		if (hidden) return [];
		const start = performance.now();
		const entries = read.call(this, type);
		resourceEntries = entries.length;
		queueMicrotask(() => {
			scanMs += performance.now() - start;
		});
		return entries;
	};

	const drawn = () =>
		new Promise<number>((done) => {
			requestAnimationFrame(() => {
				const channel = new MessageChannel();
				channel.port1.onmessage = () => done(performance.now());
				channel.port2.postMessage(null);
			});
		});

	let pending: Promise<ActivationMoments> | null = null;

	async function watch(prefix: string): Promise<ActivationMoments> {
		scanMs = 0;
		let framesBeforeMount = 0;
		const at: Record<string, number> = {};
		await new Promise<void>((done) => {
			const stop = log()?.subscribe((event) => {
				if (event.unit.kind === 'code' && event.type === 'code-settled') at.settled ??= event.at;
				if (!event.unit.id.startsWith(prefix)) return;
				at[event.type] ??= event.at;
				if (event.type === 'requested')
					requestAnimationFrame(function frame() {
						if (at.mounted) return;
						framesBeforeMount += 1;
						requestAnimationFrame(frame);
					});
				if (event.type !== 'shown') return;
				stop?.();
				done();
			});
		});
		const drawnAt = await drawn();
		return {
			requestedAt: at.requested,
			pressedAt,
			settledAt: at.settled,
			mountedAt: at.mounted,
			shownAt: at.shown,
			drawnAt,
			framesBeforeMount,
			scanMs,
			resourceEntries,
		};
	}

	return {
		ready: () =>
			until(() =>
				log()
					?.snapshot()
					.some((e) => e.unit.id === 'catalog' && e.type === 'mounted'),
			),
		hideResourceEntries() {
			hidden = true;
		},
		watch(prefix: string) {
			pending = watch(prefix);
		},
		result: () => pending,
		scripts: () =>
			read
				.call(performance, 'resource')
				.map((entry) => entry.name)
				.filter((name) => name.endsWith('.js')),
		async reimport(url: string, cycles: number) {
			const times = [];
			for (let cycle = 0; cycle < cycles; cycle += 1) {
				await sleep(20);
				const start = performance.now();
				await import(url);
				times.push(performance.now() - start);
			}
			return times;
		},
	};
}

export const PAGE_PROBE = `globalThis.__afsRepeat = (${installProbe.toString()})();`;

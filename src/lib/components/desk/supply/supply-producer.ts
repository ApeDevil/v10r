import type {
	SupplyBytes,
	SupplyCache,
	SupplyEventInput,
	SupplyEvidence,
	SupplyLog,
	SupplyTrigger,
	SupplyUnitRef,
	SupplyVariant,
	SupplyWork,
} from '#lib/desk/supply-log.ts';

/** How one variant hands over a module: eager returns what it already holds, adaptive imports it. */
export interface SupplyModule<T> {
	code: string;
	load: () => Promise<T>;
	evaluatedAtStartup: boolean;
	/** The value itself where the page already has it, so the first render can use it without a wait. */
	held?: T;
}

export class SupplyFailure extends Error {
	readonly retryable = true;

	constructor(readonly reason: string) {
		super(reason);
		this.name = 'SupplyFailure';
	}
}

const SOURCE = 'supply-producer';
const OFFLINE_REASON = 'Simulated offline: the request was refused before it left the page.';

export type SupplyEditStore = 'memory' | 'local-storage';
export type SupplyEditState = 'saved' | 'restored' | 'cleared';
const CODE_INITIATORS = new Set(['script', 'link', 'other']);

function isCodeEntry(entry: PerformanceResourceTiming): boolean {
	if (!CODE_INITIATORS.has(entry.initiatorType)) return false;
	const path = new URL(entry.name, location.href).pathname;
	return /\.(m?js|css|svelte|ts)$/.test(path) || path.includes('/_app/immutable/');
}

function cacheOf(entries: PerformanceResourceTiming[]): SupplyCache {
	if (entries.some((e) => e.workerStart > 0)) return 'service-worker';
	if (entries.some((e) => e.transferSize > 0)) return 'network';
	if (entries.every((e) => e.decodedBodySize > 0)) return 'http-cache';
	return 'unknown';
}

function bytesOf(entries: PerformanceResourceTiming[]): SupplyBytes {
	const bytes: SupplyBytes = { transfer: 0, encoded: 0, decoded: 0 };
	for (const entry of entries) {
		bytes.transfer += entry.transferSize;
		bytes.encoded += entry.encodedBodySize;
		bytes.decoded += entry.decodedBodySize;
	}
	const delivery = new Set(
		entries.map((e) => (e as PerformanceResourceTiming & { deliveryType?: string }).deliveryType),
	);
	if (delivery.size === 1) {
		const [only] = delivery;
		if (only !== undefined) bytes.deliveryType = only;
	}
	return bytes;
}

export function createSupplyProducer(log: SupplyLog, variant: SupplyVariant) {
	const evaluated = new Set<string>();
	const loadedValues = new Map<string, unknown>();
	const claimedEntries = new Set<string>();
	const refs = new Map<string, number>();
	const work = new Map<string, Map<string, SupplyWork>>();
	const pendingTriggers = new Map<string, { trigger: SupplyTrigger; via: string }>();
	let workSeq = 0;
	let offlineSimulated = false;

	if (typeof performance.setResourceTimingBufferSize === 'function') performance.setResourceTimingBufferSize(1000);

	function emit(
		unit: SupplyUnitRef,
		type: SupplyEventInput['type'],
		detail: Record<string, unknown> = {},
		evidence: SupplyEvidence = 'observed',
	) {
		return log.append({ unit, type, evidence, source: SOURCE, detail });
	}

	function codeUnit(code: string): SupplyUnitRef {
		return { kind: 'code', id: code, parent: null };
	}

	function newEntriesSince(start: number): PerformanceResourceTiming[] {
		const fresh: PerformanceResourceTiming[] = [];
		for (const entry of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
			const claim = `${entry.name}@${entry.startTime}`;
			if (entry.startTime < start || claimedEntries.has(claim) || !isCodeEntry(entry)) continue;
			claimedEntries.add(claim);
			fresh.push(entry);
		}
		return fresh;
	}

	function settleLoaded(unit: SupplyUnitRef, entries: PerformanceEntry[], seenBefore: boolean) {
		const timings = entries as PerformanceResourceTiming[];
		if (timings.length) {
			emit(unit, 'code-settled', {
				module: unit.id,
				outcome: 'ok',
				bytes: bytesOf(timings),
				cache: cacheOf(timings),
				files: timings.length,
				fromWire: timings.filter((t) => t.transferSize > 0).length,
				headerOnly: timings.filter((t) => t.transferSize > 0 && t.transferSize < t.encodedBodySize).length,
			});
			return;
		}
		emit(
			unit,
			'code-settled',
			{ module: unit.id, outcome: 'ok', bytes: null, cache: seenBefore ? 'memory' : 'unknown' },
			seenBefore ? 'observed' : 'unknown',
		);
	}

	function acquire(owner: SupplyUnitRef, dependency: string) {
		const count = (refs.get(dependency) ?? 0) + 1;
		refs.set(dependency, count);
		emit(owner, 'acquired', { dependency, refs: count });
	}

	function release(owner: SupplyUnitRef, dependency: string) {
		const count = Math.max(0, (refs.get(dependency) ?? 0) - 1);
		refs.set(dependency, count);
		emit(owner, 'released', { dependency, refs: count });
		if (count === 0 && evaluated.has(dependency))
			emit(codeUnit(dependency), 'retained', { module: dependency }, 'inferred');
	}

	function reuse<T>(module: SupplyModule<T>): T | null {
		const loaded = (loadedValues.get(module.code) as T | undefined) ?? module.held;
		if (loaded === undefined) return null;
		const unit = codeUnit(module.code);
		emit(unit, 'code-started', { module: module.code, variant });
		settleLoaded(unit, [], true);
		return loaded;
	}

	async function supply<T>(module: SupplyModule<T>, owner: SupplyUnitRef): Promise<T> {
		const unit = codeUnit(module.code);
		const start = performance.now();
		const seenBefore = module.evaluatedAtStartup || evaluated.has(module.code);
		emit(unit, 'code-started', { module: module.code, variant });
		if (offlineSimulated && !seenBefore) {
			emit(unit, 'code-settled', { module: module.code, outcome: 'error', bytes: null, cache: 'unknown' }, 'simulated');
			emit(
				owner,
				'failed',
				{ phase: 'code', reason: OFFLINE_REASON, retryable: true, online: navigator.onLine },
				'simulated',
			);
			throw new SupplyFailure(OFFLINE_REASON);
		}
		try {
			const loaded = await module.load();
			evaluated.add(module.code);
			loadedValues.set(module.code, loaded);
			settleLoaded(unit, newEntriesSince(start), seenBefore);
			return loaded;
		} catch (error) {
			newEntriesSince(start);
			const reason = error instanceof Error ? error.message : String(error);
			emit(unit, 'code-settled', { module: module.code, outcome: 'error', bytes: null, cache: 'unknown' });
			emit(owner, 'failed', { phase: 'code', reason, retryable: true, online: navigator.onLine });
			throw new SupplyFailure(reason);
		}
	}

	function recordStartup(shell: SupplyUnitRef) {
		const [navigation] = performance.getEntriesByType('navigation');
		const loadedHere = navigation && new URL(navigation.name).pathname === location.pathname;
		const startup: Array<[string, PerformanceEntry[]]> = [
			['code:page-html', loadedHere ? [navigation] : []],
			['code:shell', loadedHere ? newEntriesSince(0) : []],
		];
		for (const [code, entries] of startup) {
			const unit = codeUnit(code);
			emit(unit, 'code-started', { module: code, variant });
			settleLoaded(unit, entries, false);
			evaluated.add(code);
			acquire(shell, code);
		}
	}

	function editRecord(owner: SupplyUnitRef, documentKey: string) {
		const unit: SupplyUnitRef = { kind: 'data', id: `data:${documentKey}-edit`, parent: null };
		let held = false;
		return {
			settle(store: SupplyEditStore, edit: SupplyEditState) {
				emit(unit, 'data-started', { resource: unit.id });
				emit(unit, 'data-settled', {
					resource: unit.id,
					outcome: 'ok',
					bytes: null,
					cache: store === 'memory' ? 'memory' : 'unknown',
					revalidated: null,
					store,
					edit,
				});
				if (store !== 'memory' || held) return;
				held = true;
				acquire(owner, unit.id);
			},
			release() {
				if (!held) return;
				held = false;
				release(owner, unit.id);
			},
		};
	}

	return {
		variant,
		log,
		emit,
		reuse,
		supply,

		expectTrigger(instanceId: string, trigger: SupplyTrigger, via: string) {
			pendingTriggers.set(instanceId, { trigger, via });
		},

		takeTrigger(instanceId: string, fallback: { trigger: SupplyTrigger; via: string }) {
			const pending = pendingTriggers.get(instanceId);
			pendingTriggers.delete(instanceId);
			return pending ?? fallback;
		},

		acquire,
		release,
		recordStartup,
		editRecord,

		simulateOffline(on: boolean) {
			offlineSimulated = on;
		},

		ignoreResourcesSince(start: number) {
			newEntriesSince(start);
		},

		markEvaluated(code: string) {
			evaluated.add(code);
		},

		startWork(owner: SupplyUnitRef, kind: SupplyWork, name: string, stop: () => void): () => void {
			const key = `${name}#${++workSeq}`;
			const running = work.get(owner.id) ?? new Map<string, SupplyWork>();
			running.set(key, kind);
			work.set(owner.id, running);
			emit(owner, 'work-started', { work: kind, name });
			let stopped = false;
			return () => {
				if (stopped) return;
				stopped = true;
				stop();
				running.delete(key);
				emit(owner, 'work-stopped', { work: kind, name });
			};
		},

		openWork(owner: SupplyUnitRef): number {
			return work.get(owner.id)?.size ?? 0;
		},
	};
}

export type SupplyProducer = ReturnType<typeof createSupplyProducer>;

import type {
	SupplyBytes,
	SupplyCache,
	SupplyEventInput,
	SupplyEvidence,
	SupplyLog,
	SupplyTrigger,
	SupplyUnitRef,
	SupplyWork,
} from '#lib/desk/supply-log.ts';

export type SupplyVariant = 'eager' | 'adaptive';

/** How one variant hands over a module: eager returns what it already holds, adaptive imports it. */
export interface SupplyModule<T> {
	code: string;
	load: () => Promise<T>;
	evaluatedAtStartup: boolean;
}

export class SupplyFailure extends Error {
	readonly retryable = true;

	constructor(readonly reason: string) {
		super(reason);
		this.name = 'SupplyFailure';
	}
}

const SOURCE = 'supply-producer';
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
	const claimedEntries = new Set<string>();
	const refs = new Map<string, number>();
	const work = new Map<string, Map<string, SupplyWork>>();
	const pendingTriggers = new Map<string, { trigger: SupplyTrigger; via: string }>();
	let workSeq = 0;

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
			if (entry.startTime < start || claimedEntries.has(entry.name) || !isCodeEntry(entry)) continue;
			claimedEntries.add(entry.name);
			fresh.push(entry);
		}
		return fresh;
	}

	async function supply<T>(module: SupplyModule<T>, owner: SupplyUnitRef): Promise<T> {
		const unit = codeUnit(module.code);
		const start = performance.now();
		emit(unit, 'code-started', { module: module.code, variant });
		try {
			const loaded = await module.load();
			const entries = newEntriesSince(start);
			const seenBefore = module.evaluatedAtStartup || evaluated.has(module.code);
			evaluated.add(module.code);
			if (entries.length) {
				emit(unit, 'code-settled', {
					module: module.code,
					outcome: 'ok',
					bytes: bytesOf(entries),
					cache: cacheOf(entries),
					files: entries.length,
				});
			} else {
				emit(
					unit,
					'code-settled',
					{ module: module.code, outcome: 'ok', bytes: null, cache: seenBefore ? 'memory' : 'unknown' },
					seenBefore ? 'observed' : 'unknown',
				);
			}
			return loaded;
		} catch (error) {
			newEntriesSince(start);
			const reason = error instanceof Error ? error.message : String(error);
			emit(unit, 'code-settled', { module: module.code, outcome: 'error', bytes: null, cache: 'unknown' });
			emit(owner, 'failed', { phase: 'code', reason, retryable: true });
			throw new SupplyFailure(reason);
		}
	}

	return {
		variant,
		log,
		emit,
		supply,

		expectTrigger(instanceId: string, trigger: SupplyTrigger, via: string) {
			pendingTriggers.set(instanceId, { trigger, via });
		},

		takeTrigger(instanceId: string, fallback: { trigger: SupplyTrigger; via: string }) {
			const pending = pendingTriggers.get(instanceId);
			pendingTriggers.delete(instanceId);
			return pending ?? fallback;
		},

		acquire(owner: SupplyUnitRef, dependency: string) {
			const count = (refs.get(dependency) ?? 0) + 1;
			refs.set(dependency, count);
			emit(owner, 'acquired', { dependency, refs: count });
		},

		release(owner: SupplyUnitRef, dependency: string) {
			const count = Math.max(0, (refs.get(dependency) ?? 0) - 1);
			refs.set(dependency, count);
			emit(owner, 'released', { dependency, refs: count });
			if (count === 0 && evaluated.has(dependency))
				emit(codeUnit(dependency), 'retained', { module: dependency }, 'inferred');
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

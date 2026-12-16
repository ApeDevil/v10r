/**
 * The lifecycle both buffered analytics lanes share: fold in the instance, write one RPUSH per
 * interval, take batches off the list atomically, store them, and account for every unit that does
 * not arrive. The take is an atomic `LPOP key count`, so concurrent or repeated flushes never store
 * a batch twice; the measured command counts and bounds are on issue #204.
 */

import { redis, redisSuspendedUntil } from '#lib/server/cache/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { redisCommandReserve } from '#lib/server/reserve/index.ts';
import {
	ANALYTICS_BUFFER_FLUSH_DEADLINE_MS,
	ANALYTICS_WRITE_SPACING,
	BOT_HIT_FULL_BACKLOG_INTERVAL_MS,
	BOT_HIT_WRITE_INTERVAL_MS,
} from './config';

export interface ListBufferSpec<Entry> {
	/** Names the buffer in log lines. */
	name: string;
	key: string;
	/** Distinct keys one instance holds between writes. */
	pendingCap: number;
	/** Entries the Redis list may hold; the oldest go first. */
	backlogCap: number;
	flushBatch: number;
	/** What one held call counts: hits, requests. */
	unit: string;
	/** Units one folded entry stands for. */
	weight: (entry: Entry) => number;
}

/** Stores one taken batch and answers how many of its entries were malformed and skipped. */
export type StoreBatch = (entries: unknown[]) => Promise<number>;

export interface ListBufferCoverage {
	heldUnits: number;
	writtenUnits: number;
	droppedUnits: { pendingCap: number; unconfigured: number; unavailable: number; reserve: number };
	droppedEntries: { backlogCap: number; malformed: number; lostAfterTake: number };
}

export interface ListBuffer<Entry> {
	/** True, and the unit counted as dropped, when this deployment has no Redis to buffer in. */
	dropsUnconfigured(): boolean;
	hold(key: string, create: () => Entry, add: (held: Entry) => void): Promise<void>;
	flush(store: StoreBatch, deadlineMs?: number): Promise<number>;
	coverage(): ListBufferCoverage;
	reset(): void;
}

function emptyCoverage(): ListBufferCoverage {
	return {
		heldUnits: 0,
		writtenUnits: 0,
		droppedUnits: { pendingCap: 0, unconfigured: 0, unavailable: 0, reserve: 0 },
		droppedEntries: { backlogCap: 0, malformed: 0, lostAfterTake: 0 },
	};
}

export function createListBuffer<Entry>(spec: ListBufferSpec<Entry>): ListBuffer<Entry> {
	const pending = new Map<string, Entry>();
	let retained: Entry[] = [];
	let nextWriteAt = 0;
	let coverage = emptyCoverage();
	let reportedDrops = 0;
	let warnedUnconfigured = false;
	let warnedUnavailableAt = 0;

	const unitsOf = (entries: readonly Entry[]) => entries.reduce((sum, entry) => sum + spec.weight(entry), 0);
	const writerDrops = () =>
		coverage.droppedUnits.pendingCap +
		coverage.droppedUnits.unconfigured +
		coverage.droppedUnits.unavailable +
		coverage.droppedUnits.reserve;

	function reportUnavailable(err: unknown): void {
		if (Date.now() - warnedUnavailableAt < 60_000) return;
		warnedUnavailableAt = Date.now();
		console.error(`[analytics] ${spec.name} write failed — Upstash Redis unavailable ${describeFailure(err)}`);
	}

	function reportDrops(): void {
		const total = writerDrops();
		if (total === reportedDrops) return;
		const { pendingCap, unavailable, reserve } = coverage.droppedUnits;
		console.warn(
			`[analytics] ${spec.name}: ${total - reportedDrops} ${spec.unit} not recorded ` +
				`(since start: ${pendingCap} over the key cap, ${unavailable} with Redis unavailable, ` +
				`${reserve} to keep the command reserve)`,
		);
		reportedDrops = total;
	}

	async function write(): Promise<void> {
		if (!redis) return;
		const suspendedUntil = redisSuspendedUntil('write');
		if (suspendedUntil !== null) {
			nextWriteAt = suspendedUntil;
			return;
		}
		const spacing = ANALYTICS_WRITE_SPACING[redisCommandReserve()];
		if (!Number.isFinite(spacing)) {
			nextWriteAt = Date.now() + BOT_HIT_WRITE_INTERVAL_MS;
			coverage.droppedUnits.reserve += unitsOf(retained) + unitsOf([...pending.values()]);
			retained = [];
			pending.clear();
			reportDrops();
			return;
		}
		nextWriteAt = Date.now() + BOT_HIT_WRITE_INTERVAL_MS * spacing;
		const carried = retained;
		const fresh = [...pending.values()];
		retained = [];
		pending.clear();
		reportDrops();
		const batch = [...carried, ...fresh];
		if (batch.length === 0) return;
		let length: number;
		try {
			length = await redis.rpush(spec.key, ...batch);
		} catch (err) {
			reportUnavailable(err);
			coverage.droppedUnits.unavailable += unitsOf(carried);
			retained = fresh;
			return;
		}
		coverage.writtenUnits += unitsOf(batch);
		if (length >= spec.backlogCap) nextWriteAt = Date.now() + BOT_HIT_FULL_BACKLOG_INTERVAL_MS;
		if (length > spec.backlogCap) await redis.ltrim(spec.key, -spec.backlogCap, -1).catch(reportUnavailable);
	}

	function dropsUnconfigured(): boolean {
		if (redis) return false;
		coverage.heldUnits++;
		coverage.droppedUnits.unconfigured++;
		if (!warnedUnconfigured) {
			console.error(`[analytics] ${spec.name}: dropped — Upstash Redis is not configured`);
			warnedUnconfigured = true;
		}
		return true;
	}

	return {
		dropsUnconfigured,

		async hold(key, create, add) {
			if (dropsUnconfigured()) return;
			coverage.heldUnits++;
			const held = pending.get(key);
			if (held) add(held);
			else if (pending.size >= spec.pendingCap) coverage.droppedUnits.pendingCap++;
			else pending.set(key, create());
			if (Date.now() < nextWriteAt) return;
			await write();
		},

		async flush(store, deadlineMs = ANALYTICS_BUFFER_FLUSH_DEADLINE_MS) {
			if (!redis) return 0;
			const backlog = await redis.llen(spec.key);
			if (backlog > spec.backlogCap) {
				const over = backlog - spec.backlogCap;
				console.warn(`[analytics] ${spec.name} backlog ${backlog} over cap — dropping the oldest ${over}`);
				await redis.ltrim(spec.key, over, -1);
				coverage.droppedEntries.backlogCap += over;
			}

			const deadline = Date.now() + deadlineMs;
			const maxBatches = Math.ceil(spec.backlogCap / spec.flushBatch) + 1;
			let flushed = 0;
			for (let batch = 0; batch < maxBatches && Date.now() < deadline; batch++) {
				const taken = await redis.lpop<unknown[]>(spec.key, spec.flushBatch);
				if (!Array.isArray(taken) || taken.length === 0) break;
				try {
					coverage.droppedEntries.malformed += await store(taken);
				} catch (err) {
					await redis.rpush(spec.key, ...taken).catch((pushErr) => {
						coverage.droppedEntries.lostAfterTake += taken.length;
						console.error(
							`[analytics] ${spec.name}: ${taken.length} entries lost — store failed and the return failed ${describeFailure(pushErr)}`,
						);
					});
					throw err;
				}
				flushed += taken.length;
				if (taken.length < spec.flushBatch) break;
			}
			return flushed;
		},

		coverage() {
			return structuredClone(coverage);
		},

		reset() {
			pending.clear();
			retained = [];
			nextWriteAt = 0;
			coverage = emptyCoverage();
			reportedDrops = 0;
			warnedUnconfigured = false;
			warnedUnavailableAt = 0;
		},
	};
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Deadline, DeadlineExceededError, startDeadline } from '#lib/server/http/deadline.ts';
import {
	DEFAULT_NEEDS_MS,
	DEFAULT_SHED_ABOVE,
	defineBreaker,
	defineBulkhead,
	defineShedder,
	ResilienceError,
	resetBreakers,
	retryWithin,
} from './index';

vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

const HEALTHY_MS = 20;
const REQUEST_BUDGET_MS = 1_000;
const POOL = { maxConcurrent: 4, maxQueued: 4 };
const POLICY = { attempts: 3, baseDelayMs: 50, maxDelayMs: 200, attemptMaxMs: 300 };
const PAUSE_SECONDS = 30;

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	resetBreakers();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function service() {
	const state = { answersAfterMs: HEALTHY_MS, calls: 0, busiest: 0, busy: 0 };
	const call = (signal: AbortSignal) =>
		new Promise<string>((resolve, reject) => {
			state.calls++;
			state.busy++;
			state.busiest = Math.max(state.busiest, state.busy);
			const answer = setTimeout(() => {
				state.busy--;
				resolve('answer');
			}, state.answersAfterMs);
			signal.addEventListener('abort', () => {
				clearTimeout(answer);
				state.busy--;
				reject(signal.reason);
			});
		});
	return { state, call };
}

interface Outcome {
	result: 'served' | 'refused' | 'timed-out';
	tookMs: number;
}

async function outcomeOf(work: () => Promise<unknown>): Promise<Outcome> {
	const started = performance.now();
	const result = await work().then(
		() => 'served' as const,
		(error: unknown) => {
			if (error instanceof ResilienceError) return 'refused' as const;
			if (error instanceof DeadlineExceededError) return 'timed-out' as const;
			throw error;
		},
	);
	return { result, tookMs: performance.now() - started };
}

async function finished<T>(work: Promise<T>): Promise<T> {
	let done = false;
	const watched = work.finally(() => {
		done = true;
	});
	watched.catch(() => {});
	while (!done) await vi.advanceTimersByTimeAsync(1);
	return watched;
}

const count = (outcomes: Outcome[], result: Outcome['result']) =>
	outcomes.filter((outcome) => outcome.result === result).length;

function guarded(name: string, dependency: ReturnType<typeof service>) {
	const pool = defineBulkhead({ name, ...POOL });
	const breaker = defineBreaker({
		name,
		openForSeconds: PAUSE_SECONDS,
		failureThreshold: 5,
		failureWindowSeconds: 60,
	});
	const ask = async (deadline: Deadline) => {
		if (await breaker.isOpen('service')) throw new ResilienceError('breaker_open', `${name} is paused`);
		return deadline.run((leaving) =>
			pool.run(
				() =>
					retryWithin(deadline, POLICY, async (signal) => {
						try {
							return await dependency.call(signal);
						} catch (error) {
							await breaker.recordFailure('service');
							throw error;
						}
					}),
				leaving,
			),
		);
	};
	return { pool, ask };
}

describe('a service that stops answering while callers keep coming', () => {
	it('bounds every wait and every call, leaves the capability beside it alone, and returns to normal', async () => {
		const failing = service();
		const beside = service();
		const search = guarded('search', failing);
		const profile = guarded('profile', beside);
		const crowd = (count: number, ask: typeof search.ask) =>
			finished(
				Promise.all(Array.from({ length: count }, () => outcomeOf(() => ask(startDeadline(REQUEST_BUDGET_MS))))),
			);

		expect(await crowd(4, search.ask)).toEqual(Array(4).fill({ result: 'served', tookMs: HEALTHY_MS }));

		failing.state.calls = 0;
		failing.state.answersAfterMs = 60_000;
		const [stuck, unaffected] = await Promise.all([crowd(20, search.ask), crowd(4, profile.ask)]);
		expect(count(stuck, 'served')).toBe(0);
		expect(count(stuck, 'refused')).toBe(20 - POOL.maxConcurrent - POOL.maxQueued);
		expect(count(stuck, 'timed-out')).toBe(POOL.maxConcurrent + POOL.maxQueued);
		for (const { result, tookMs } of stuck)
			expect(tookMs).toBeLessThanOrEqual(result === 'refused' ? 1 : REQUEST_BUDGET_MS);
		expect(unaffected).toEqual(Array(4).fill({ result: 'served', tookMs: HEALTHY_MS }));
		expect(failing.state.busiest).toBe(POOL.maxConcurrent);
		expect(failing.state.calls).toBeLessThanOrEqual((POOL.maxConcurrent + POOL.maxQueued) * POLICY.attempts);
		expect(search.pool.load).toBe(0);

		const callsBeforePause = failing.state.calls;
		const paused = await crowd(20, search.ask);
		expect(count(paused, 'refused')).toBe(20);
		expect(failing.state.calls).toBe(callsBeforePause);

		failing.state.answersAfterMs = HEALTHY_MS;
		await vi.advanceTimersByTimeAsync(PAUSE_SECONDS * 1_000);
		expect(await crowd(4, search.ask)).toEqual(Array(4).fill({ result: 'served', tookMs: HEALTHY_MS }));
		expect(search.pool.load).toBe(0);
	});
});

describe('work that ignores its signal', () => {
	it('keeps its place until it ends, so a pool of one never runs two', async () => {
		const pool = defineBulkhead({ name: 'stubborn', maxConcurrent: 1, maxQueued: 1 });
		const stubborn = service();
		stubborn.state.answersAfterMs = 1_000;
		const deaf = new AbortController().signal;
		const outcomes: Outcome[] = [];
		for (let caller = 0; caller < 4; caller++) {
			outcomes.push(
				await finished(
					outcomeOf(() => startDeadline(100).run((leaving) => pool.run(() => stubborn.call(deaf), leaving))),
				),
			);
		}
		expect(outcomes).toEqual(Array(4).fill({ result: 'timed-out', tookMs: 100 }));
		expect(stubborn.state).toMatchObject({ calls: 1, busiest: 1 });

		await vi.advanceTimersByTimeAsync(1_000);
		expect(pool.load).toBe(0);
		expect(await finished(pool.run(async () => 'served'))).toBe('served');
	});
});

describe('one crowded pool shared by optional and critical work', () => {
	it('drops optional work first and keeps room for critical work', async () => {
		const store = service();
		store.state.answersAfterMs = 500;
		const pool = defineBulkhead({ name: 'store', ...POOL });
		const shedder = defineShedder({ name: 'store', shedAbove: DEFAULT_SHED_ABOVE, needsMs: DEFAULT_NEEDS_MS });
		const request = startDeadline(REQUEST_BUDGET_MS);
		const holding = Array.from({ length: 5 }, () => pool.run(() => store.call(request.signal())));

		const optional = shedder.admit('background', { load: pool.load, remainingMs: request.remainingMs() });
		const critical = shedder.admit('critical', { load: pool.load, remainingMs: request.remainingMs() });
		expect(optional).toMatchObject({ admit: false, reason: 'load' });
		expect(critical).toMatchObject({ admit: true });
		expect(await finished(pool.run(async () => 'saved'))).toBe('saved');
		await finished(Promise.all(holding));

		expect(shedder.admit('background', { load: pool.load, remainingMs: 1_000 })).toMatchObject({ admit: true });
	});
});

describe('a critical write with nothing left to spend', () => {
	function ledger() {
		const written: string[] = [];
		return { written, write: async () => void written.push('order') };
	}

	it('is refused before it starts when the pool is full', async () => {
		const pool = defineBulkhead({ name: 'orders', maxConcurrent: 1, maxQueued: 0 });
		const slow = service();
		const { written, write } = ledger();
		const holding = pool.run(() => slow.call(new AbortController().signal));

		const refusal = await pool.run(write).catch((error: unknown) => error);
		expect(refusal).toMatchObject({ kind: 'bulkhead_full' });
		expect((refusal as ResilienceError).toStatus()).toBe(503);
		expect(written).toEqual([]);

		await finished(holding);
		await pool.run(write);
		expect(written).toEqual(['order']);
	});

	it('is refused before it starts when the budget is spent', async () => {
		const request = startDeadline(100);
		const { written, write } = ledger();
		await vi.advanceTimersByTimeAsync(100);

		await expect(request.run(write)).rejects.toMatchObject({ kind: 'deadline' });
		await expect(retryWithin(request, POLICY, write)).rejects.toMatchObject({ kind: 'deadline' });
		expect(written).toEqual([]);
	});

	it('never runs behind the back of a caller that was told it timed out in the queue', async () => {
		const pool = defineBulkhead({ name: 'orders', maxConcurrent: 1, maxQueued: 1 });
		const slow = service();
		slow.state.answersAfterMs = 500;
		const { written, write } = ledger();
		const holding = pool.run(() => slow.call(new AbortController().signal));

		const told = await finished(outcomeOf(() => startDeadline(100).run((leaving) => pool.run(write, leaving))));
		expect(told).toEqual({ result: 'timed-out', tookMs: 100 });
		await finished(holding);
		expect(written).toEqual([]);
		expect(pool.load).toBe(0);
	});
});

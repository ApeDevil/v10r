import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimRefresh, coalesce, inFlightCount } from './singleflight';

vi.mock('./client', () => ({ redis: null }));

describe('coalesce', () => {
	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	it('collapses a burst of callers into ONE execution', async () => {
		let rebuilds = 0;
		const work = async () => {
			rebuilds++;
			await new Promise((r) => setTimeout(r, 10));
			return 'value';
		};

		// The whole point of the pattern: 100 simultaneous misses, one upstream rebuild.
		const results = await Promise.all(Array.from({ length: 100 }, () => coalesce('report', work)));

		expect(rebuilds).toBe(1);
		expect(results).toHaveLength(100);
		expect(new Set(results)).toEqual(new Set(['value']));
	});

	it('gives followers the leader rejection rather than a different answer', async () => {
		let attempts = 0;
		const failing = async () => {
			attempts++;
			await new Promise((r) => setTimeout(r, 5));
			throw new Error('upstream down');
		};

		const settled = await Promise.allSettled([coalesce('k', failing), coalesce('k', failing)]);

		expect(attempts).toBe(1);
		const [leader, follower] = settled.map((s) => (s.status === 'rejected' ? s.reason : null));
		expect(leader).toBeInstanceOf(Error);
		expect(follower).toBe(leader);
	});

	it('deduplicates rather than memoizes — a later call runs again', async () => {
		let runs = 0;
		const work = async () => ++runs;

		await coalesce('k', work);
		await coalesce('k', work);

		expect(runs).toBe(2);
		expect(inFlightCount()).toBe(0);
	});

	it('keeps separate keys separate', async () => {
		const slow = (label: string) => async () => {
			await new Promise((r) => setTimeout(r, 5));
			return label;
		};

		const [a, b] = await Promise.all([coalesce('a', slow('a')), coalesce('b', slow('b'))]);

		expect([a, b]).toEqual(['a', 'b']);
	});

	it('releases the key even when the work throws synchronously', async () => {
		await expect(
			coalesce('boom', () => {
				throw new Error('sync');
			}),
		).rejects.toThrow('sync');

		// A leaked entry would deadlock this key for the life of the process.
		expect(inFlightCount()).toBe(0);
	});
});

describe('coalesce with callers that leave', () => {
	const hang = (signal: AbortSignal) =>
		new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

	it('ends only the leaving caller and keeps the run while one without a signal waits', async () => {
		const leaver = new AbortController();
		let finish!: (value: string) => void;
		let run!: AbortSignal;
		const work = (signal: AbortSignal) => {
			run = signal;
			return new Promise<string>((resolve) => {
				finish = resolve;
			});
		};

		const left = coalesce('k', work, leaver.signal);
		const kept = coalesce('k', work);
		leaver.abort(new Error('left'));
		await expect(left).rejects.toThrow('left');
		expect(run.aborted).toBe(false);
		finish('value');
		await expect(kept).resolves.toBe('value');
	});

	it('aborts the run with its last caller and does not hand the cancellation to the next', async () => {
		const only = new AbortController();
		const abandoned = coalesce('k', hang, only.signal);
		only.abort(new Error('left'));
		const next = coalesce('k', async () => 'fresh');

		await expect(abandoned).rejects.toThrow('left');
		await expect(next).resolves.toBe('fresh');
		expect(inFlightCount()).toBe(0);
	});

	it('keeps a newer run joinable when the abandoned one settles late', async () => {
		const only = new AbortController();
		let settleOld!: (value: string) => void;
		const old = coalesce('k', () => new Promise<string>((resolve) => (settleOld = resolve)), only.signal);
		only.abort(new Error('left'));
		await expect(old).rejects.toThrow('left');

		let settleNew!: (value: string) => void;
		const second = coalesce('k', () => new Promise<string>((resolve) => (settleNew = resolve)));
		settleOld('old');
		await new Promise((resolve) => setTimeout(resolve, 0));
		const joined = coalesce('k', async () => 'a third run');
		settleNew('new');
		expect(await Promise.all([second, joined])).toEqual(['new', 'new']);
	});

	it('starts nothing for a caller that already left', async () => {
		const work = vi.fn(async () => 'value');
		await expect(coalesce('k', work, AbortSignal.abort(new Error('left')))).rejects.toThrow('left');
		expect(work).not.toHaveBeenCalled();
	});

	it('does not signal a run that finished', async () => {
		const caller = new AbortController();
		let run!: AbortSignal;
		await coalesce(
			'k',
			async (signal) => {
				run = signal;
			},
			caller.signal,
		);
		caller.abort();
		expect(run.aborted).toBe(false);
	});
});

describe('claimRefresh without Redis', () => {
	it('lets every caller refresh — there is no shared state to coordinate through', async () => {
		await expect(claimRefresh('k')).resolves.toBe(true);
	});
});

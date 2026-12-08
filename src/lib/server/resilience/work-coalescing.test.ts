import { describe, expect, it } from 'vitest';
import { ResilienceError } from './errors';
import { defineWorkCoalescing, type WorkIdentity } from './work-coalescing';

/** A promise the test settles by hand, so concurrency is asserted rather than timed. */
function gate<T = string>() {
	let open!: (value: T) => void;
	let fail!: (error: unknown) => void;
	const opened = new Promise<T>((resolve, reject) => {
		open = resolve;
		fail = reject;
	});
	return { open, fail, opened };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const render = (work: string, scope = 'owner-a'): WorkIdentity => ({ work, scope });

describe('defineWorkCoalescing', () => {
	it('joins equal work: concurrent requests for one identity run the work once and get its result', async () => {
		const pool = defineWorkCoalescing({ name: 'render', maxConcurrent: 2 });
		const held = gate();
		let starts = 0;
		const work = async () => {
			starts++;
			return held.opened;
		};

		const calls = Array.from({ length: 3 }, () => pool.run(render('song@r1'), work));
		expect(pool.running).toBe(1);
		expect(pool.participants(render('song@r1'))).toBe(3);

		held.open('master');
		await expect(Promise.all(calls)).resolves.toEqual(['master', 'master', 'master']);
		expect(starts).toBe(1);
		expect(pool.running).toBe(0);
	});

	it('admits distinct work up to the budget and refuses the next before any allocation', async () => {
		const pool = defineWorkCoalescing({ name: 'render', maxConcurrent: 2 });
		const held = gate();
		let starts = 0;
		const work = async () => {
			starts++;
			return held.opened;
		};

		const first = pool.run(render('a'), work);
		const second = pool.run(render('b'), work);
		const third = pool.run(render('c'), work);

		await expect(third).rejects.toBeInstanceOf(ResilienceError);
		await expect(third).rejects.toMatchObject({ kind: 'bulkhead_full' });
		expect(starts).toBe(2);
		expect(pool.running).toBe(2);

		// Equal work still joins at capacity: joining takes no slot.
		const joined = pool.run(render('a'), work);
		expect(starts).toBe(2);

		held.open('done');
		await expect(Promise.all([first, second, joined])).resolves.toEqual(['done', 'done', 'done']);
	});

	it('never joins across scopes: the same work for another owner is its own run', async () => {
		const pool = defineWorkCoalescing({ name: 'render', maxConcurrent: 2 });
		const results: string[] = [];
		const forOwner = (owner: string) => pool.run(render('song@r1', owner), async () => `${owner}'s master`);

		results.push(...(await Promise.all([forOwner('owner-a'), forOwner('owner-b')])));
		expect(results).toEqual(["owner-a's master", "owner-b's master"]);
	});

	it('hands every participant the same rejection, then forgets it: the next request starts fresh', async () => {
		const pool = defineWorkCoalescing({ name: 'render', maxConcurrent: 1 });
		const held = gate();
		const failing = async () => held.opened;
		const first = pool.run(render('a'), failing);
		const second = pool.run(render('a'), failing);
		const failure = new Error('worker crashed');
		held.fail(failure);

		const outcomes = await Promise.allSettled([first, second]);
		expect(outcomes).toEqual([
			{ status: 'rejected', reason: failure },
			{ status: 'rejected', reason: failure },
		]);
		expect(pool.running).toBe(0);
		await expect(pool.run(render('a'), async () => 'retried')).resolves.toBe('retried');
	});

	it('releases the slot when work throws synchronously', async () => {
		const pool = defineWorkCoalescing({ name: 'render', maxConcurrent: 1 });
		const throwing = (() => {
			throw new Error('bad input');
		}) as unknown as () => Promise<string>;
		await expect(pool.run(render('a'), throwing)).rejects.toThrow('bad input');
		expect(pool.running).toBe(0);
		await expect(pool.run(render('b'), async () => 'next')).resolves.toBe('next');
	});

	it('lets one participant leave without cancelling the others; the run aborts only when the last leaves', async () => {
		const pool = defineWorkCoalescing({ name: 'render', maxConcurrent: 1 });
		const held = gate();
		let runSignal!: AbortSignal;
		const work = async (signal: AbortSignal) => {
			runSignal = signal;
			return held.opened;
		};
		const leaving = new AbortController();
		const staying = new AbortController();

		const left = pool.run(render('a'), work, leaving.signal);
		const kept = pool.run(render('a'), work, staying.signal);
		leaving.abort(new Error('client went away'));
		await expect(left).rejects.toThrow('client went away');
		expect(runSignal.aborted).toBe(false);
		expect(pool.participants(render('a'))).toBe(1);

		held.open('master');
		await expect(kept).resolves.toBe('master');

		const lastHeld = gate();
		const last = new AbortController();
		let lastSignal!: AbortSignal;
		const abandoned = pool.run(
			render('b'),
			async (signal) => {
				lastSignal = signal;
				return lastHeld.opened;
			},
			last.signal,
		);
		last.abort(new Error('gone'));
		await expect(abandoned).rejects.toThrow('gone');
		expect(lastSignal.aborted).toBe(true);
		// The slot is held until the work itself settles, so abandoned work cannot be overtaken by more.
		expect(pool.running).toBe(1);
		lastHeld.open('unused');
		await flush();
		expect(pool.running).toBe(0);
	});
});

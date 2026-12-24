import { vi } from 'vitest';

type Fate = 'fail' | 'resend' | 'apply-then-fail';

/** The shared budget counts as Redis keeps them. A script or a pipeline is one round trip, which can be made to fail. */
export function createBudgetStore() {
	const counts = new Map<string, number>();
	const marks = new Set<string>();
	const nextFates: Fate[] = [];
	let down = false;

	function add(key: string, tokens: number): number {
		const total = (counts.get(key) ?? 0) + tokens;
		counts.set(key, total);
		return total;
	}

	const roundTrip = vi.fn(async (work: () => unknown) => {
		const fate = down ? 'fail' : nextFates.shift();
		if (fate === 'fail') throw new Error('ERR max requests limit exceeded');
		const answer = work();
		if (fate === 'apply-then-fail') throw new TypeError('fetch failed');
		return fate === 'resend' ? work() : answer;
	});

	function charge(keys: string[], [weight, ...limits]: number[]): number {
		const full = keys.findIndex((key, i) => (counts.get(key) ?? 0) + weight > limits[i]);
		if (full >= 0) return full + 1;
		for (const key of keys) add(key, weight);
		return 0;
	}

	function settleOnce([account, site, mark]: string[], [delta]: number[]): number {
		if (marks.has(mark)) return 0;
		marks.add(mark);
		add(account, delta);
		add(site, delta);
		return 0;
	}

	return {
		counts,
		roundTrip,
		failNext: (times = 1) => nextFates.push(...Array<Fate>(times).fill('fail')),
		/** The reply is lost and the client sends the same request again. */
		resendNext: () => nextFates.push('resend'),
		applyThenFailNext: () => nextFates.push('apply-then-fail'),
		setDown(next: boolean) {
			down = next;
		},
		reset() {
			counts.clear();
			marks.clear();
			nextFates.length = 0;
			down = false;
		},
		redis: {
			mget: vi.fn(async (...keys: string[]) => keys.map((key) => counts.get(key) ?? null)),
			get: vi.fn(async (key: string) => counts.get(key) ?? null),
			eval: (script: string, keys: string[], args: number[]) =>
				roundTrip(() => (script.includes("'NX'") ? settleOnce(keys, args) : charge(keys, args))),
			pipeline() {
				const queued: Array<() => unknown> = [];
				const chain = {
					incrby(key: string, tokens: number) {
						queued.push(() => add(key, tokens));
						return chain;
					},
					expire() {
						queued.push(() => 1);
						return chain;
					},
					exec: () => roundTrip(() => queued.map((run) => run())),
				};
				return chain;
			},
		},
	};
}

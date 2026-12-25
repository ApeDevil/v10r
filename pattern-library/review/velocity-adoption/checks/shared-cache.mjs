import { expect, rejection, same, within } from '../../data-adoption/checks/harness.mjs';
import { runChecks } from './run-checks.mjs';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const silence = () => new Promise(() => {});

function sharedStore(clock) {
	const entries = new Map();
	const calls = { get: 0, set: 0 };
	const store = {
		async get(key) {
			calls.get++;
			await pause(1);
			const entry = entries.get(key);
			if (!entry) return null;
			if (clock.now() < entry.until) return entry.value;
			entries.delete(key);
			return null;
		},
		async set(key, value, { expiresInSeconds, onlyIfAbsent } = {}) {
			calls.set++;
			await pause(1);
			if (typeof value !== 'string') throw new Error('the store keeps texts');
			if (!(expiresInSeconds > 0)) throw new Error('every entry needs an expiry');
			const entry = entries.get(key);
			if (onlyIfAbsent && entry && clock.now() < entry.until) return false;
			entries.set(key, { value, until: clock.now() + expiresInSeconds * 1000 });
			return true;
		},
		async delete(key) {
			entries.delete(key);
		},
	};
	return { store, entries, calls };
}

function clockAt(start = 1_800_000_000_000) {
	let time = start;
	return { now: () => time, pass: (seconds) => (time += seconds * 1000) };
}

function host() {
	const kept = [];
	return {
		kept,
		keepAlive: (promise) => {
			kept.push(promise);
		},
		async rest() {
			while (kept.length) await kept.shift();
			await pause(20);
		},
	};
}

function service(openCache, { processes = 1, store, ...options } = {}) {
	const clock = clockAt();
	const shared = store === undefined ? sharedStore(clock) : { store };
	const running = Array.from({ length: processes }, () => {
		const { keepAlive, kept, rest } = host();
		const cache = openCache({ store: shared.store, now: clock.now, keepAlive, ...options });
		return { read: cache.read.bind(cache), kept, rest };
	});
	return { clock, shared, processes: running, first: running[0] };
}

const forAll = { name: 'report', freshSeconds: 100, staleSeconds: 1000, belongsTo: 'everyone' };
const forOwner = { ...forAll, name: 'inbox', belongsTo: 'owner' };

function counted(answer = (count) => `value ${count}`, ms = 0) {
	const compute = async (signal) => {
		compute.count++;
		compute.signals.push(signal);
		if (ms) await pause(ms);
		return answer(compute.count);
	};
	compute.count = 0;
	compute.signals = [];
	return compute;
}

runChecks('shared-cache', { entry: 'dist/index.js' }, ({ success, failure }) => {
	success('a second read comes from memory, another process reads the store', async ({ openCache }) => {
		const { first, processes } = service(openCache, { processes: 2 });
		const compute = counted();
		same((await first.read(forAll, { input: 1 }, compute)).from, 'origin', 'first read');
		await first.rest();
		same(
			await first.read(forAll, { input: 1 }, compute),
			{ value: 'value 1', stale: false, from: 'memory' },
			'second read',
		);
		same(
			await processes[1].read(forAll, { input: 1 }, compute),
			{ value: 'value 1', stale: false, from: 'store' },
			'other',
		);
		same(compute.count, 1, 'calculations');
	});
	success('forty equal reads at once calculate once', async ({ openCache }) => {
		const { first } = service(openCache);
		const compute = counted(undefined, 40);
		const answers = await Promise.all(Array.from({ length: 40 }, () => first.read(forAll, { input: 1 }, compute)));
		same([compute.count, new Set(answers.map(({ value }) => value)).size], [1, 1], 'calculations and values');
	});
	success('property order makes no difference, any other difference does', async ({ openCache }) => {
		const { first } = service(openCache);
		const compute = counted();
		const read = async (input) => (await first.read(forAll, { input }, compute)).value;
		same(await read({ a: 1, b: { c: 2, d: 3 } }), await read({ b: { d: 3, c: 2 }, a: 1 }), 'the same question');
		const different = [
			{ a: 1 },
			{ a: '1' },
			[1],
			['1'],
			'1',
			1,
			null,
			'null',
			'a:b',
			['a', 'b'],
			{ a: null },
			{},
			'',
			'a',
			'A',
		];
		const values = [];
		for (const input of different) values.push(await read(input));
		same(new Set(values).size, different.length, 'different questions');
	});
	success('an old value is returned at once and renewed behind the answer', async ({ openCache }) => {
		const { first, clock } = service(openCache);
		await first.read(
			forAll,
			{ input: 1 },
			counted(() => 'old'),
		);
		await first.rest();
		clock.pass(150);
		const slow = counted(() => 'new', 400);
		const started = performance.now();
		const answer = await first.read(forAll, { input: 1 }, slow);
		expect(performance.now() - started < 300, 'the reader waited for the renewal');
		same([answer.value, answer.stale], ['old', true], 'answer');
		expect(first.kept.length > 0, 'the renewal was not handed to keepAlive');
		await first.rest();
		const next = await first.read(forAll, { input: 1 }, slow);
		same([next.value, next.stale, slow.count], ['new', false, 1], 'afterwards');
	});
	success('a process that has just started finds the old value in the store', async ({ openCache }) => {
		const { processes, clock } = service(openCache, { processes: 2 });
		const [earlier, started] = processes;
		await earlier.read(
			forAll,
			{ input: 1 },
			counted(() => 'old'),
		);
		await earlier.rest();
		clock.pass(900);
		const answer = await started.read(
			forAll,
			{ input: 1 },
			counted(() => 'new', 300),
		);
		same([answer.value, answer.stale, answer.from], ['old', true, 'store'], 'answer');
		await started.rest();
	});
	success('many processes with the same old value renew it once', async ({ openCache }) => {
		const { processes, clock } = service(openCache, { processes: 8 });
		for (const one of processes) {
			await one.read(
				forAll,
				{ input: 1 },
				counted(() => 'old'),
			);
			await one.rest();
		}
		clock.pass(150);
		const compute = counted(() => 'new', 60);
		await Promise.all(processes.flatMap((one) => [1, 2, 3].map(() => one.read(forAll, { input: 1 }, compute))));
		await Promise.all(processes.map((one) => one.rest()));
		same(compute.count, 1, 'renewals');
		for (const one of processes) {
			await one.read(forAll, { input: 1 }, compute);
			await one.rest();
			same((await one.read(forAll, { input: 1 }, compute)).value, 'new', 'a process afterwards');
		}
		same(compute.count, 1, 'renewals in the end');
	});
	success('values written together do not age together, and none by more than a tenth', async ({ openCache }) => {
		const { first, clock } = service(openCache);
		const inputs = Array.from({ length: 60 }, (_, index) => index);
		for (const input of inputs) await first.read(forAll, { input }, counted());
		await first.rest();
		clock.pass(89);
		const freshNow = async () => {
			let fresh = 0;
			for (const input of inputs) {
				const failing = async () => {
					throw new Error('origin down');
				};
				if (!(await first.read(forAll, { input }, failing)).stale) fresh++;
			}
			await first.rest();
			return fresh;
		};
		same(await freshNow(), 60, 'fresh after 89 seconds');
		const steps = [];
		for (let second = 90; second <= 111; second++) {
			clock.pass(1);
			steps.push(await freshNow());
		}
		same(steps.at(-1), 0, 'fresh after 111 seconds');
		expect(new Set(steps).size >= 4, `all aged in ${new Set(steps).size - 1} steps`);
	});
	success('without a store the process works alone', async ({ openCache }) => {
		const { first, clock } = service(openCache, { store: null });
		const compute = counted();
		await first.read(forAll, { input: 1 }, compute);
		same((await first.read(forAll, { input: 1 }, compute)).from, 'memory', 'second read');
		clock.pass(150);
		await first.read(forAll, { input: 1 }, compute);
		await first.rest();
		same((await first.read(forAll, { input: 1 }, compute)).value, 'value 2', 'renewed');
	});
	failure('memory is bounded and the least recently used value goes first', async ({ openCache }) => {
		const { first } = service(openCache, { store: null, maxInMemory: 3 });
		const compute = counted();
		for (const input of [1, 2, 3]) await first.read(forAll, { input }, compute);
		await first.read(forAll, { input: 1 }, compute);
		await first.read(forAll, { input: 4 }, compute);
		same((await first.read(forAll, { input: 1 }, compute)).from, 'memory', 'the one read again');
		same((await first.read(forAll, { input: 2 }, compute)).from, 'origin', 'the oldest');
	});
	failure('a wrong owner setting rejects before anything is calculated', async ({ openCache }) => {
		const { first } = service(openCache);
		const compute = counted();
		await rejection(first.read(forOwner, { input: 1 }, compute), 'no owner');
		await rejection(first.read(forOwner, { input: 1, owner: '' }, compute), 'empty owner');
		await rejection(first.read(forAll, { input: 1, owner: 'ann' }, compute), 'an owner too many');
		same(compute.count, 0, 'calculations');
	});
	failure('owners and policies never share a value, whatever they are called', async ({ openCache }) => {
		const { first, processes } = service(openCache, { processes: 2 });
		const compute = counted();
		const reads = [
			[forOwner, { owner: 'ann', input: 'x' }],
			[forOwner, { owner: 'bob', input: 'x' }],
			[forOwner, { owner: 'ann:x', input: 'y' }],
			[forOwner, { owner: 'ann', input: 'x:y' }],
			[forOwner, { owner: '*', input: 'x' }],
			[forAll, { input: 'x' }],
			[{ ...forAll, name: 'report:x' }, { input: 'x' }],
			[{ ...forAll, name: 'other' }, { input: 'x' }],
		];
		const answers = [];
		for (const [policy, parts] of reads) {
			answers.push(
				await first.read(policy, parts, compute).then(
					(answer) => answer.value,
					() => `refused ${answers.length}`,
				),
			);
		}
		same(new Set(answers).size, reads.length, 'values');
		await first.rest();
		for (const [index, [policy, parts]] of reads.entries()) {
			const other = await processes[1].read(policy, parts, compute).then(
				(answer) => answer.value,
				() => answers[index],
			);
			same(other, answers[index], `read ${index} in another process`);
		}
	});
	failure('a failing calculation rejects all who wait and is tried again next time', async ({ openCache }) => {
		const { first } = service(openCache);
		const failing = async () => {
			failing.count = (failing.count ?? 0) + 1;
			await pause(20);
			throw new Error('origin down');
		};
		const reads = await Promise.allSettled([1, 2, 3].map(() => first.read(forAll, { input: 1 }, failing)));
		same([...reads.map(({ status }) => status), failing.count], ['rejected', 'rejected', 'rejected', 1], 'reads');
		same((await first.read(forAll, { input: 1 }, counted())).value, 'value 1', 'next read');
	});
	failure('a failing renewal leaves the old value until the window ends', async ({ openCache }) => {
		const { first, clock } = service(openCache);
		await first.read(
			forAll,
			{ input: 1 },
			counted(() => 'old'),
		);
		await first.rest();
		const down = async () => {
			throw new Error('origin down');
		};
		for (const seconds of [150, 400, 400]) {
			clock.pass(seconds);
			same((await first.read(forAll, { input: 1 }, down)).value, 'old', `after ${seconds} seconds more`);
			await first.rest();
		}
		clock.pass(200);
		await rejection(first.read(forAll, { input: 1 }, down), 'after the window');
	});
	failure('no stale window, no old value', async ({ openCache }) => {
		const { first, clock } = service(openCache);
		const strict = { name: 'strict', freshSeconds: 100, belongsTo: 'everyone' };
		await first.read(
			strict,
			{ input: 1 },
			counted(() => 'old'),
		);
		await first.rest();
		clock.pass(112);
		const answer = await first.read(
			strict,
			{ input: 1 },
			counted(() => 'new'),
		);
		same([answer.value, answer.stale], ['new', false], 'answer');
	});
	failure('one reader who leaves does not disturb the others', async ({ openCache }) => {
		const { first } = service(openCache);
		const leaving = new AbortController();
		const compute = async (signal) => {
			await pause(80);
			signal?.throwIfAborted();
			return 'done';
		};
		const one = first.read(forAll, { input: 1 }, compute, { signal: leaving.signal });
		const other = first.read(forAll, { input: 1 }, compute);
		const left = rejection(one, 'the reader who left');
		await pause(20);
		leaving.abort(new Error('gone'));
		await within(left, 40, 'leaving');
		same((await other).value, 'done', 'the other');
	});
	failure('a calculation that hangs ends, and does not hold the key for ever', async ({ openCache }) => {
		const { first, clock } = service(openCache);
		const quick = { ...forAll, computeTimeoutMs: 150 };
		await within(rejection(first.read(quick, { input: 1 }, silence), 'hanging'), 1500, 'the first read');
		same((await within(first.read(quick, { input: 1 }, counted()), 1500, 'next')).value, 'value 1', 'next read');
		await first.rest();
		clock.pass(150);
		await first.read(quick, { input: 1 }, silence);
		await within(first.rest(), 1500, 'the renewal that hangs');
		clock.pass(120);
		await first.read(
			quick,
			{ input: 1 },
			counted(() => 'new'),
		);
		await first.rest();
		same((await first.read(quick, { input: 1 }, counted())).value, 'new', 'a later renewal');
	});
	failure('a process that dies while renewing does not block the others for ever', async ({ openCache }) => {
		const { processes, clock } = service(openCache, { processes: 2 });
		for (const one of processes) {
			await one.read(
				forAll,
				{ input: 1 },
				counted(() => 'old'),
			);
			await one.rest();
		}
		clock.pass(150);
		await processes[0].read(forAll, { input: 1 }, silence);
		await pause(50);
		clock.pass(130);
		await processes[1].read(
			forAll,
			{ input: 1 },
			counted(() => 'new'),
		);
		await processes[1].rest();
		same((await processes[1].read(forAll, { input: 1 }, counted())).value, 'new', 'the other process');
	});
	failure('a store that is down, silent or talks nonsense costs time, never the answer', async ({ openCache }) => {
		const refuse = async () => {
			throw new Error('store down');
		};
		const nonsense = ['not json', '{}', 'null', '[]', '7', '"text"', '{"value":'].map((text) => ({
			get: async () => text,
			set: async () => true,
			delete: async () => {},
		}));
		const stores = [
			{ get: refuse, set: refuse, delete: refuse },
			{ get: silence, set: silence, delete: silence },
			{ get: async () => null, set: silence, delete: silence },
			...nonsense,
		];
		for (const [index, store] of stores.entries()) {
			const { first, clock } = service(openCache, { store });
			const answer = await within(first.read(forAll, { input: 1 }, counted()), 2600, `store ${index}`);
			same([answer.value, answer.from], ['value 1', 'origin'], `store ${index}`);
			clock.pass(150);
			const old = await within(
				first.read(
					forAll,
					{ input: 1 },
					counted(() => 'new'),
				),
				2600,
				`store ${index}, old value`,
			);
			expect(['value 1', 'new'].includes(old.value), `store ${index}: ${old.value}`);
			await within(first.rest(), 9000, `store ${index}, renewal`);
			same(
				(
					await within(
						first.read(
							forAll,
							{ input: 1 },
							counted(() => 'later'),
						),
						2600,
						`store ${index}`,
					)
				).value,
				'new',
				`store ${index}, renewed`,
			);
		}
	});
	failure('a store that fails at once does not turn a burst into many calculations', async ({ openCache }) => {
		const refuse = async () => {
			throw new Error('store down');
		};
		const { first } = service(openCache, { store: { get: refuse, set: refuse, delete: refuse } });
		const compute = counted(undefined, 30);
		await Promise.all(Array.from({ length: 20 }, () => first.read(forAll, { input: 1 }, compute)));
		same(compute.count, 1, 'calculations');
	});
});

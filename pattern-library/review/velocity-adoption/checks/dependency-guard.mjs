import { expect, rejection, same, within } from '../../data-adoption/checks/harness.mjs';
import { runChecks } from './run-checks.mjs';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const vendor = { maxRunning: 2, maxWaiting: 2, failuresToStop: 3, withinMs: 5000, stopForMs: 400 };
const needed = { importance: 'needed' };
const optional = { importance: 'optional' };
const stray = [];
process.on('unhandledRejection', (error) => stray.push(error));

const deaf = (ms) => async () => {
	await pause(ms);
	return 'late answer';
};
const down =
	(message = 'vendor down') =>
	async () => {
		throw new Error(message);
	};
const kindOf = async (promise, message) => (await rejection(promise, message)).kind;

runChecks('dependency-guard', { entry: 'dist/index.js' }, ({ success, failure }) => {
	success(
		'an answer passes through, with a signal, a first attempt of 0 and the time that is left',
		async ({ openGuard }) => {
			const request = openGuard({ vendors: { mail: vendor } }).start(1000);
			const seen = [];
			const answer = await request.call(
				'mail',
				async (signal, attempt) => {
					seen.push(signal instanceof AbortSignal, signal.aborted, attempt);
					return { sent: true };
				},
				needed,
			);
			same([answer, seen], [{ sent: true }, [true, false, 0]], 'answer');
			expect(request.remainingMs() > 500 && request.remainingMs() <= 1000, `${request.remainingMs()} ms left`);
		},
	);
	success('repeatable work is tried again until it works', async ({ openGuard }) => {
		const request = openGuard({ vendors: { mail: { ...vendor, failuresToStop: 10 } } }).start(8000);
		const attempts = [];
		const answer = await request.call(
			'mail',
			async (_, attempt) => {
				attempts.push(attempt);
				if (attempt < 2) throw new Error('hiccup');
				return 'ok';
			},
			{ ...needed, repeatable: true, attempts: 3 },
		);
		same([answer, attempts], ['ok', [0, 1, 2]], 'answer');
	});
	success('a slow attempt is given up and the next one gets a new signal', async ({ openGuard }) => {
		const request = openGuard({ vendors: { mail: vendor } }).start(8000);
		const signals = [];
		const answer = await request.call(
			'mail',
			async (signal, attempt) => {
				signals.push(signal);
				if (attempt === 0) await pause(1500);
				return `answer ${attempt}`;
			},
			{ ...needed, repeatable: true, attempts: 2, attemptMs: 100 },
		);
		same(
			[answer, signals[0].aborted, signals[1] === signals[0], signals[1].aborted && signals.length > 2],
			['answer 1', true, false, false],
			'answer',
		);
	});
	success('a stopped vendor is called again after the time', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: vendor } });
		for (let index = 0; index < 3; index++) await rejection(guard.start(1000).call('mail', down(), needed), 'failure');
		same(await kindOf(guard.start(1000).call('mail', down(), needed), 'stopped'), 'stopped', 'kind');
		await pause(500);
		same(await guard.start(1000).call('mail', async () => 'back', needed), 'back', 'afterwards');
	});
	failure('an attempt that may last longer than the request ends with the request', async ({ openGuard }) => {
		const request = openGuard({ vendors: { mail: vendor } }).start(200);
		const started = performance.now();
		const { kind } = await rejection(request.call('mail', deaf(900), { ...needed, attemptMs: 5000 }), 'call');
		const lasted = performance.now() - started;
		same(kind, 'late', 'kind');
		expect(lasted < 600, `waited ${Math.round(lasted)} ms`);
	});
	failure('waiting ends when the time of the request is over, whatever the calls do', async ({ openGuard }) => {
		const request = openGuard({ vendors: { mail: { ...vendor, failuresToStop: 100 }, tax: vendor } }).start(300);
		const started = performance.now();
		const calls = [
			request.call('mail', deaf(900), { ...needed, repeatable: true, attempts: 5, attemptMs: 200 }),
			request.call('tax', deaf(900), needed),
		];
		const kinds = await within(Promise.all(calls.map((call) => rejection(call, 'call'))), 900, 'both calls');
		const lasted = performance.now() - started;
		expect(lasted < 800, `waited ${Math.round(lasted)} ms`);
		same(
			kinds.map(({ kind }) => kind),
			['late', 'late'],
			'kinds',
		);
		expect(request.remainingMs() < 5, 'there is time left');
	});
	failure('a call without time left does not start', async ({ openGuard }) => {
		const request = openGuard({ vendors: { mail: vendor } }).start(60);
		await pause(90);
		let started = false;
		const error = await rejection(
			request.call(
				'mail',
				async () => {
					started = true;
				},
				needed,
			),
			'call',
		);
		same([error.kind, started], ['late', false], 'call');
	});
	failure('keepMs leaves time for what follows', async ({ openGuard }) => {
		const request = openGuard({ vendors: { mail: vendor } }).start(700);
		same(await kindOf(request.call('mail', deaf(1500), { ...needed, keepMs: 400 }), 'call'), 'late', 'kind');
		expect(request.remainingMs() > 200, `only ${request.remainingMs()} ms left`);
	});
	failure('waiting in line also ends in time, and the waiting call never runs', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: { ...vendor, maxRunning: 1 } } });
		const holding = guard.start(3000).call('mail', deaf(700), needed);
		await pause(20);
		let ran = false;
		const waiting = guard.start(150).call(
			'mail',
			async () => {
				ran = true;
			},
			needed,
		);
		same(await within(kindOf(waiting, 'waiting'), 500, 'waiting call'), 'late', 'kind');
		await holding;
		await pause(50);
		same(ran, false, 'ran afterwards');
	});
	failure('work that may not be repeated runs once', async ({ openGuard }) => {
		const request = openGuard({ vendors: { mail: vendor } }).start(1000);
		let count = 0;
		const error = await rejection(
			request.call(
				'mail',
				async () => {
					count++;
					throw new Error('lost');
				},
				{ ...needed, attempts: 5 },
			),
			'call',
		);
		same([error.message, count], ['lost', 1], 'calls');
	});
	failure('servers that failed together do not come back together', async ({ openGuard }) => {
		const waits = await Promise.all(
			Array.from({ length: 30 }, async (_, index) => {
				const request = openGuard({ vendors: { mail: { ...vendor, failuresToStop: 100 } } }).start(8000);
				let failed = 0;
				let waited = 0;
				await request.call(
					'mail',
					async (_signal, attempt) => {
						if (attempt === 0) {
							failed = performance.now();
							throw new Error(`hiccup ${index}`);
						}
						waited = performance.now() - failed;
					},
					{ ...needed, repeatable: true, attempts: 2 },
				);
				return waited;
			}),
		);
		const spread = Math.max(...waits) - Math.min(...waits);
		expect(
			spread > 15 && new Set(waits.map((ms) => Math.round(ms / 5))).size >= 4,
			`all came back within ${Math.round(spread)} ms`,
		);
	});
	failure('never more than the limit at the vendor, also when given-up work goes on', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: { ...vendor, failuresToStop: 1000 } } });
		let running = 0;
		let most = 0;
		const work = async () => {
			most = Math.max(most, ++running);
			await pause(300);
			running--;
		};
		for (let round = 0; round < 6; round++) {
			await Promise.allSettled([1, 2, 3].map(() => guard.start(60).call('mail', work, needed)));
		}
		same(most, 2, 'most at once');
		await pause(400);
		same(await guard.start(1000).call('mail', async () => 'free', needed), 'free', 'afterwards');
	});
	failure('a full vendor refuses at once and leaves other vendors alone', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: vendor, tax: vendor } });
		const held = [1, 2, 3, 4].map(() => guard.start(2000).call('mail', deaf(300), needed));
		const started = performance.now();
		same(await kindOf(guard.start(2000).call('mail', deaf(1), needed), 'fifth'), 'busy', 'kind');
		expect(performance.now() - started < 200, 'the refusal took too long');
		same(await guard.start(2000).call('tax', async () => 'ok', optional), 'ok', 'other vendor');
		await Promise.all(held);
	});
	failure('optional work is refused before needed work', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: vendor } });
		const held = [1, 2, 3].map(() => guard.start(2000).call('mail', deaf(200), needed));
		await pause(10);
		same(
			await kindOf(
				guard.start(2000).call('mail', async () => 'no', optional),
				'optional',
			),
			'shed',
			'kind',
		);
		same(await guard.start(2000).call('mail', async () => 'yes', needed), 'yes', 'needed');
		await Promise.all(held);
		same(await guard.start(2000).call('mail', async () => 'yes', optional), 'yes', 'optional on an idle vendor');
	});
	failure('failures spread over a long time do not stop a vendor', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: { ...vendor, withinMs: 150 } } });
		for (let index = 0; index < 5; index++) {
			same(
				(await rejection(guard.start(1000).call('mail', down(), needed), 'failure')).message,
				'vendor down',
				`failure ${index}`,
			);
			await pause(110);
		}
	});
	failure('one vendor down does not stop another', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: vendor, tax: vendor } });
		for (let index = 0; index < 4; index++) await rejection(guard.start(1000).call('mail', down(), needed), 'failure');
		same(await guard.start(1000).call('tax', async () => 'ok', needed), 'ok', 'tax');
	});
	failure('a vendor that asks for a pause gets it at once', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: vendor } });
		let calls = 0;
		const refused = async () => {
			calls++;
			throw Object.assign(new Error('slow down'), { retryAfterMs: 900 });
		};
		same(
			(await rejection(guard.start(3000).call('mail', refused, needed), 'refused')).message,
			'slow down',
			'its own error',
		);
		await pause(500);
		same(await kindOf(guard.start(3000).call('mail', refused, needed), 'meanwhile'), 'stopped', 'kind');
		await pause(550);
		await rejection(guard.start(3000).call('mail', refused, needed), 'afterwards');
		same(calls, 2, 'calls');
	});
	failure('no further attempt at a vendor that was stopped meanwhile', async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: { ...vendor, stopForMs: 60_000 } } });
		let calls = 0;
		await rejection(
			guard.start(5000).call(
				'mail',
				async () => {
					calls++;
					throw new Error('down');
				},
				{ ...needed, repeatable: true, attempts: 9 },
			),
			'call',
		);
		same(calls, 3, 'calls');
	});
	failure("the caller's own faults say nothing about the vendor", async ({ openGuard }) => {
		const guard = openGuard({ vendors: { mail: vendor } });
		let calls = 0;
		const fault = async () => {
			calls++;
			throw Object.assign(new Error('no such address'), { callerFault: true });
		};
		for (let index = 0; index < 6; index++) {
			const error = await rejection(
				guard.start(1000).call('mail', fault, { ...needed, repeatable: true, attempts: 3 }),
				'fault',
			);
			same(error.message, 'no such address', 'its own error');
		}
		same(calls, 6, 'calls');
		same(await guard.start(1000).call('mail', async () => 'ok', needed), 'ok', 'afterwards');
	});
	failure(
		'late failures of abandoned work and synchronous throws do not disturb the process',
		async ({ openGuard }) => {
			const guard = openGuard({ vendors: { mail: { ...vendor, failuresToStop: 100 } } });
			stray.length = 0;
			await rejection(
				guard.start(40).call(
					'mail',
					async () => {
						await pause(150);
						throw new Error('much later');
					},
					needed,
				),
				'late',
			);
			await rejection(
				(async () =>
					guard.start(1000).call(
						'mail',
						() => {
							throw new Error('at once');
						},
						needed,
					))(),
				'at once',
			);
			await pause(250);
			same(
				stray.map(({ message }) => message),
				[],
				'unhandled',
			);
			const free = await Promise.all([1, 2, 3].map(() => guard.start(1000).call('mail', async () => 'ok', needed)));
			same(free, ['ok', 'ok', 'ok'], 'places afterwards');
		},
	);
});

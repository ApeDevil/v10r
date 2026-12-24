import { expect, runChecks, same } from '../../data-adoption/checks/harness.mjs';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function shop({ open }, { leaseMs = 5000, maxAttempts = 3, ...changes } = {}) {
	const calls = { reserve: 0, charge: [], invoice: 0 };
	const reserve = {
		name: 'reserve',
		kind: 'database',
		async run({ query, input }) {
			calls.reserve++;
			await query('insert into effect (step, item) values ($1, $2)', ['reserve', input.item]);
			await changes.reserve?.();
			return { reserved: input.item };
		},
	};
	const charge = {
		name: 'charge',
		kind: 'external',
		async run({ key }) {
			calls.charge.push(key);
			return { payment: (await changes.charge?.(calls.charge.length)) ?? 'paid' };
		},
	};
	const invoice = {
		name: 'invoice',
		kind: 'database',
		async run({ query, input }) {
			calls.invoice++;
			await query('insert into effect (step, item) values ($1, $2)', ['invoice', input.item]);
			await changes.invoice?.(calls.invoice);
			return calls.invoice;
		},
	};
	const runner = await open({ steps: changes.steps ?? [reserve, charge, invoice], leaseMs, maxAttempts });
	await runner.sql('create table effect (step text not null, item text not null)');
	const effects = async () => (await runner.sql('select step from effect order by step')).map(({ step }) => step);
	return { runner, calls, effects };
}
const names = ({ results }) => results.map(({ name }) => name);

runChecks('durable-step-execution', ({ success, failure }) => {
	success('a run goes through its steps once, in order', async (module) => {
		const { runner, effects, calls } = await shop(module);
		same(await runner.work(), null, 'nothing to do');
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		same((await runner.status(id)).status, 'waiting', 'before');
		same(await runner.work(), { id, status: 'done' }, 'work');
		same(
			await runner.status(id),
			{
				status: 'done',
				attempts: 1,
				results: [
					{ name: 'reserve', result: { reserved: 'lamp' } },
					{ name: 'charge', result: { payment: 'paid' } },
					{ name: 'invoice', result: 1 },
				],
			},
			'status',
		);
		same([await effects(), calls.charge.length, await runner.work()], [['invoice', 'reserve'], 1, null], 'effects');
		await runner.close();
	});
	success('the same order key is the same run, also at once and after the end', async (module) => {
		const { runner, effects } = await shop(module);
		const ids = await Promise.all([1, 2, 3].map(() => runner.enqueue('order-1', { item: 'lamp' })));
		same(new Set(ids).size, 1, 'runs');
		await runner.work();
		same(await runner.enqueue('order-1', { item: 'lamp' }), ids[0], 'after the end');
		same([await runner.work(), (await effects()).length], [null, 2], 'nothing is done again');
		await runner.close();
	});
	success('several workers share the runs', async (module) => {
		const { runner, effects } = await shop(module, { charge: () => pause(40) });
		for (let index = 0; index < 5; index++) await runner.enqueue(`order-${index}`, { item: `item-${index}` });
		const taken = (await Promise.all(Array.from({ length: 8 }, () => runner.work()))).filter(Boolean);
		same([taken.length, new Set(taken.map(({ id }) => id)).size], [5, 5], 'taken');
		same((await effects()).length, 10, 'effects');
		await runner.close();
	});
	failure('a failing database step leaves nothing behind, and the next try goes on from there', async (module) => {
		const { runner, effects, calls } = await shop(module, {
			invoice: (call) => {
				if (call === 1) throw new Error('printer on fire');
			},
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		same((await runner.work()).status, 'waiting', 'first try');
		same([await effects(), names(await runner.status(id))], [['reserve'], ['reserve', 'charge']], 'in between');
		same((await runner.work()).status, 'done', 'second try');
		same([await effects(), calls.reserve, calls.charge.length], [['invoice', 'reserve'], 1, 1], 'end');
		same((await runner.status(id)).attempts, 2, 'attempts');
		await runner.close();
	});
	failure('an external step that fails is repeated with the same key', async (module) => {
		const { runner, calls } = await shop(module, {
			charge: (call) => {
				if (call === 1) throw new Error('no answer');
			},
		});
		await runner.enqueue('order-1', { item: 'lamp' });
		await runner.enqueue('order-2', { item: 'cup' });
		for (let round = 0; round < 4; round++) await runner.work();
		same([calls.charge.length, new Set(calls.charge).size], [3, 2], 'calls and keys');
		await runner.close();
	});
	failure('a run that always fails is dead after its tries', async (module) => {
		const { runner, calls } = await shop(module, {
			charge: () => {
				throw new Error('refused');
			},
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		same(
			[(await runner.work()).status, (await runner.work()).status, (await runner.work()).status],
			['waiting', 'waiting', 'dead'],
			'tries',
		);
		same([await runner.work(), calls.charge.length], [null, 3], 'afterwards');
		const { status, attempts } = await runner.status(id);
		same([status, attempts], ['dead', 3], 'status');
		same(await runner.enqueue('order-1', { item: 'lamp' }), id, 'enqueued again');
		same(await runner.work(), null, 'a dead run is not revived');
		await runner.close();
	});
	failure('a worker that died is replaced after the lease, not before', async (module) => {
		const { runner, effects, calls } = await shop(module, {
			leaseMs: 400,
			charge: (call) => (call === 1 ? new Promise(() => {}) : undefined),
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		runner.work();
		await pause(120);
		same([(await runner.status(id)).status, await runner.work()], ['running', null], 'within the lease');
		await pause(500);
		same(await runner.work(), { id, status: 'done' }, 'after the lease');
		same([await effects(), calls.reserve, new Set(calls.charge).size], [['invoice', 'reserve'], 1, 1], 'end');
		await runner.close();
	});
	failure('a slow worker that wakes up changes nothing', async (module) => {
		const { promise, resolve } = Promise.withResolvers();
		const { runner, effects } = await shop(module, {
			leaseMs: 300,
			charge: (call) => (call === 1 ? promise.then(() => 'late') : 'paid by the second'),
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		const slow = runner.work();
		await pause(500);
		await runner.work();
		const before = await runner.status(id);
		resolve();
		await slow;
		same(await runner.status(id), before, 'status');
		same([before.status, before.results[1].result.payment], ['done', 'paid by the second'], 'result');
		same(await effects(), ['invoice', 'reserve'], 'effects');
		await runner.close();
	});
	failure('a slow worker that fails late does not take the run from its successor', async (module) => {
		const late = Promise.withResolvers();
		const second = Promise.withResolvers();
		const { runner, effects } = await shop(module, {
			leaseMs: 300,
			charge: (call) => (call === 1 ? late.promise : call === 2 ? second.promise : 'third'),
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		const slow = runner.work();
		await pause(500);
		const successor = runner.work();
		await pause(60);
		late.reject(new Error('too late'));
		await slow;
		same([(await runner.status(id)).status, await runner.work()], ['running', null], 'while the successor works');
		second.resolve('paid');
		same(await successor, { id, status: 'done' }, 'successor');
		same(await effects(), ['invoice', 'reserve'], 'effects');
		await runner.close();
	});
	failure('a slow worker that succeeds while its successor still works changes nothing', async (module) => {
		const late = Promise.withResolvers();
		const second = Promise.withResolvers();
		const { runner, effects, calls } = await shop(module, {
			leaseMs: 300,
			charge: (call) => (call === 1 ? late.promise : second.promise),
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		const slow = runner.work();
		await pause(500);
		const successor = runner.work();
		await pause(60);
		late.resolve('late');
		await slow;
		same([names(await runner.status(id)), await effects()], [['reserve'], ['reserve']], 'while the successor works');
		second.resolve('paid by the second');
		same(await successor, { id, status: 'done' }, 'successor');
		same((await runner.status(id)).results[1].result.payment, 'paid by the second', 'result');
		same([await effects(), calls.invoice], [['invoice', 'reserve'], 1], 'end');
		await runner.close();
	});
	failure('a database step whose result cannot be stored does not count half', async (module) => {
		const circular = {};
		circular.self = circular;
		const { runner, effects } = await shop(module, {
			steps: [
				{
					name: 'write',
					kind: 'database',
					async run({ query }) {
						await query('insert into effect (step, item) values ($1, $2)', ['write', 'lamp']);
						return circular;
					},
				},
			],
		});
		const id = await runner.enqueue('order-1', null);
		for (let round = 0; round < 3; round++) {
			await runner.work();
			same((await effects()).length, names(await runner.status(id)).length, 'effects and finished steps');
		}
		await runner.close();
	});
	failure('steps that together take longer than the lease keep the run', async (module) => {
		const slow = (name) => ({ name, kind: 'external', run: () => pause(250).then(() => name) });
		const { runner } = await shop(module, { leaseMs: 500, steps: ['a', 'b', 'c', 'd'].map(slow) });
		const id = await runner.enqueue('order-1', {});
		const first = runner.work();
		for (let round = 0; round < 8; round++) {
			await pause(100);
			same(await runner.work(), null, 'taken away while alive');
		}
		same(await first, { id, status: 'done' }, 'end');
		const end = await runner.status(id);
		same([end.attempts, names(end)], [1, ['a', 'b', 'c', 'd']], 'attempts and results');
		await runner.close();
	});
	failure('a run that outlived its lease with no successor still gets every step', async (module) => {
		const { runner, effects } = await shop(module, {
			leaseMs: 300,
			charge: (call) => (call === 1 ? pause(500) : undefined),
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		for (let round = 0; round < 4 && (await runner.status(id)).status !== 'done'; round++) {
			await runner.work();
			await pause(350);
		}
		const end = await runner.status(id);
		same([end.status, names(end)], ['done', ['reserve', 'charge', 'invoice']], 'end');
		same(await effects(), ['invoice', 'reserve'], 'effects');
		await runner.close();
	});
	failure('a run whose workers all die ends as dead', async (module) => {
		const { runner, calls } = await shop(module, {
			leaseMs: 200,
			maxAttempts: 2,
			charge: () => new Promise(() => {}),
		});
		const id = await runner.enqueue('order-1', { item: 'lamp' });
		for (let round = 0; round < 4; round++) {
			runner.work();
			await pause(350);
		}
		same([calls.charge.length, (await runner.status(id)).status], [2, 'dead'], 'end');
		await runner.close();
	});
	failure('a step without a result counts as finished', async (module) => {
		let calls = 0;
		const { runner } = await shop(module, {
			steps: [
				{ name: 'quiet', kind: 'external', run: async () => void calls++ },
				{
					name: 'last',
					kind: 'external',
					async run() {
						expect(calls === 1, 'the quiet step ran again');
						if (!this.tried) {
							this.tried = true;
							throw new Error('once');
						}
					},
				},
			],
		});
		const id = await runner.enqueue('order-1', null);
		await runner.work();
		same((await runner.work()).status, 'done', 'second try');
		same([calls, names(await runner.status(id))], [1, ['quiet', 'last']], 'end');
		await runner.close();
	});
});

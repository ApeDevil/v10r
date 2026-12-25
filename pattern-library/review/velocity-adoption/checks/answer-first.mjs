import { expect, same, within } from '../../data-adoption/checks/harness.mjs';
import { runChecks } from './run-checks.mjs';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const after = async (ms, answer) => {
	await pause(ms);
	return typeof answer === 'function' ? answer() : answer;
};
const stray = [];
process.on('unhandledRejection', (error) => stray.push(error));

function shop(createApp, change = {}) {
	const seen = { saved: [], effects: [], kept: [], lines: [] };
	const app = createApp({
		saveOrder: async (order) => {
			await pause(20);
			seen.saved.push(order);
		},
		loadOrder: async (id) => {
			await pause(15);
			return id === 'a1' ? { id, item: 'lamp' } : null;
		},
		lookups: [
			{ name: 'stock', run: () => after(60, 3) },
			{ name: 'price', run: () => after(60, 12) },
		],
		effects: [
			{ name: 'mail', run: (order) => after(400, () => seen.effects.push(['mail', order.id])) },
			{ name: 'index', run: (order) => after(400, () => seen.effects.push(['index', order.id])) },
		],
		isStaff: async (request) => request.headers.get('x-staff') === 'yes',
		keepAlive: (promise) => seen.kept.push(promise),
		log: (line) => seen.lines.push(line),
		...change,
	});
	const handle = typeof app === 'function' ? app : app.handle;
	return { seen, handle: (request) => handle(request) };
}
const post = (body, headers = {}) =>
	new Request('http://shop.test/orders', {
		method: 'POST',
		headers: { 'content-type': 'application/json', ...headers },
		body: typeof body === 'string' ? body : JSON.stringify(body),
	});
const get = (path, headers = {}) => new Request(`http://shop.test${path}`, { headers });
const staff = { 'x-staff': 'yes' };
const order = { id: 'a1', item: 'green lamp' };

function timings(response) {
	const header = response.headers.get('server-timing') ?? '';
	expect(header !== '', 'no Server-Timing header');
	expect(header.length < 8192, `Server-Timing has ${header.length} characters`);
	const names = new Map();
	for (const entry of header.split(',')) {
		const match =
			/^\s*([!#$%&'*+.^_`|~0-9A-Za-z-]+)\s*((?:;\s*(?:dur=\d+(?:\.\d+)?|desc=(?:"[^"]*"|[\w-]+))\s*)*)$/.exec(entry);
		expect(match, `not a valid entry: ${entry.slice(0, 80)}`);
		names.set(match[1], Number(/dur=([\d.]+)/.exec(match[2])?.[1] ?? Number.NaN));
	}
	return names;
}

runChecks('answer-first', { entry: 'dist/index.js' }, ({ success, failure }) => {
	success('an order is saved before the answer, the effects do not hold it up', async ({ createApp }) => {
		const { seen, handle } = shop(createApp);
		const started = performance.now();
		const response = await handle(post(order));
		const lasted = performance.now() - started;
		same([response.status, await response.json(), seen.saved, seen.effects], [201, order, [order], []], 'answer');
		expect(lasted < 350, `the answer took ${Math.round(lasted)} ms`);
		expect(seen.kept.length > 0, 'nothing was handed to keepAlive');
		await Promise.all(seen.kept);
		same(seen.effects.map(([name]) => name).sort(), ['index', 'mail'], 'effects');
	});
	success('independent lookups run side by side', async ({ createApp }) => {
		const { handle } = shop(createApp, {
			lookups: [1, 2, 3, 4, 5].map((index) => ({ name: `l${index}`, run: () => after(150, index) })),
		});
		const started = performance.now();
		const response = await handle(get('/orders/a1'));
		same(
			[response.status, await response.json()],
			[200, { order: { id: 'a1', item: 'lamp' }, lookups: { l1: 1, l2: 2, l3: 3, l4: 4, l5: 5 } }],
			'answer',
		);
		const lasted = performance.now() - started;
		expect(lasted < 420, `five lookups of 150 ms took ${Math.round(lasted)} ms`);
	});
	success('staff see where the time went', async ({ createApp }) => {
		const { handle } = shop(createApp);
		const read = timings(await handle(get('/orders/a1', staff)));
		for (const name of ['load', 'stock', 'price', 'unattributed', 'total'])
			expect(read.get(name) >= 0, `${name} is missing`);
		expect(
			read.get('load') >= 10 && read.get('stock') >= 50 && read.get('total') >= read.get('stock'),
			JSON.stringify([...read]),
		);
		const saved = timings(await handle(post(order, staff)));
		expect(saved.get('save') >= 15 && saved.has('unattributed'), JSON.stringify([...saved]));
	});
	success('time that no step explains is reported, and overlap does not make it negative', async ({ createApp }) => {
		const slowDoor = shop(createApp, { isStaff: () => after(80, true), lookups: [] });
		const read = timings(await slowDoor.handle(get('/orders/a1')));
		const other = [...read]
			.filter(([name]) => !['load', 'unattributed', 'total'].includes(name))
			.reduce((sum, [, ms]) => sum + ms, 0);
		expect(read.get('total') >= 70 && read.get('unattributed') + other >= 40, JSON.stringify([...read]));
		const overlap = timings(await shop(createApp).handle(get('/orders/a1', staff)));
		expect(overlap.get('unattributed') >= 0 && overlap.get('unattributed') < 60, JSON.stringify([...overlap]));
	});
	success('the catalogue may be stored by caches', async ({ createApp }) => {
		const response = await shop(createApp).handle(get('/catalog'));
		same([response.status, await response.json()], [200, { items: [] }], 'answer');
		same(response.headers.get('cache-control')?.replaceAll(' ', ''), 'public,s-maxage=60', 'Cache-Control');
	});
	failure('an answer that caches store never tells the steps, not even to staff', async ({ createApp }) => {
		same([...timings(await shop(createApp).handle(get('/catalog', staff))).keys()], ['total'], 'names');
	});
	failure('nobody else learns the steps, also when it is unknown who asks', async ({ createApp }) => {
		const doubtful = [
			undefined,
			async () => undefined,
			async () => null,
			async () => {
				throw new Error('no session store');
			},
		];
		for (const [index, isStaff] of doubtful.entries()) {
			const { handle } = shop(createApp, isStaff ? { isStaff } : {});
			for (const request of [get('/orders/a1'), post(order), get('/orders/zz'), get('/nowhere')]) {
				const response = await handle(request);
				expect(response.status < 500, `status ${response.status} with doubt ${index}`);
				same([...timings(response).keys()], ['total'], `names, ${index}`);
			}
		}
	});
	failure('strange and numerous names keep the header valid and small', async ({ createApp }) => {
		const names = [
			'price, tax;v2',
			'größe',
			'a"b',
			'',
			'new\r\nline',
			'x'.repeat(5000),
			...Array.from({ length: 600 }, (_, index) => `lookup number ${index}`),
		];
		const { handle } = shop(createApp, { lookups: names.map((name) => ({ name, run: async () => 1 })) });
		const response = await handle(get('/orders/a1', staff));
		same([response.status, Object.keys((await response.json()).lookups).length], [200, names.length], 'answer');
		expect(timings(response).has('total'), 'no total');
	});
	failure('a failing effect is logged by name and disturbs nobody', async ({ createApp }) => {
		stray.length = 0;
		const done = [];
		const { seen, handle } = shop(createApp, {
			effects: [
				{
					name: 'mail',
					run: async (one) => {
						throw new Error(`cannot send ${one.item} for ${one.id}`);
					},
				},
				{
					name: 'statistics',
					run: (one) => {
						throw new Error(`no table for ${one.item}`);
					},
				},
				{ name: 'index', run: () => after(10, () => done.push('index')) },
			],
		});
		const response = await handle(post({ id: 'customer-77', item: 'secret gift' }));
		same(response.status, 201, 'status');
		await within(Promise.all(seen.kept), 1000, 'what was kept');
		await pause(20);
		same([done, stray.length], [['index'], 0], 'other effects and unhandled failures');
		const log = seen.lines.join('\n');
		expect(log.includes('mail') && log.includes('statistics'), `log: ${log}`);
		expect(!log.includes('secret gift') && !log.includes('customer-77'), `the log holds customer data: ${log}`);
	});
	failure('an effect that blocks before its first pause does not hold up the answer', async ({ createApp }) => {
		const { seen, handle } = shop(createApp, {
			effects: [
				{
					name: 'heavy',
					run: async () => {
						const end = performance.now() + 500;
						while (performance.now() < end);
					},
				},
			],
		});
		const started = performance.now();
		await handle(post(order));
		expect(performance.now() - started < 400, 'the answer waited for the effect');
		await Promise.all(seen.kept);
	});
	failure('when saving fails nothing else happens and nothing is told', async ({ createApp }) => {
		const { seen, handle } = shop(createApp, {
			saveOrder: async () => {
				throw new Error('duplicate key in table orders_v2');
			},
		});
		for (const headers of [{}, staff]) {
			const response = await handle(post(order, headers));
			same(response.status, 500, 'status');
			expect(!(await response.text()).includes('orders_v2'), 'the answer tells the reason');
			expect(timings(response).has('total'), 'no total');
		}
		await Promise.all(seen.kept);
		await pause(450);
		same(seen.effects, [], 'effects');
	});
	failure('a wrong body is refused before anything is saved', async ({ createApp }) => {
		const { seen, handle } = shop(createApp);
		for (const body of [
			'',
			'{',
			'null',
			'[]',
			'7',
			{},
			{ id: 'a' },
			{ id: '', item: 'x' },
			{ id: 1, item: 'x' },
			{ id: 'a', item: '' },
			{ id: 'a', item: ['x'] },
		]) {
			const response = await handle(post(body));
			same(response.status, 400, `status of ${JSON.stringify(body)}`);
			expect(timings(response).has('total'), 'no total');
		}
		await Promise.all(seen.kept);
		same([seen.saved, seen.effects], [[], []], 'saved');
	});
	failure('a failing lookup is null, a failing load is an error without details', async ({ createApp }) => {
		const partly = shop(createApp, {
			lookups: [
				{
					name: 'stock',
					run: async () => {
						throw new Error('down');
					},
				},
				{
					name: 'tax',
					run: () => {
						throw new Error('at once');
					},
				},
				{ name: 'price', run: async () => 12 },
			],
		});
		same(
			(await (await partly.handle(get('/orders/a1'))).json()).lookups,
			{ stock: null, tax: null, price: 12 },
			'lookups',
		);
		const broken = shop(createApp, {
			loadOrder: async () => {
				throw new Error('orders_v2 is gone');
			},
		});
		const response = await broken.handle(get('/orders/a1'));
		same(response.status, 500, 'status');
		expect(!(await response.text()).includes('orders_v2'), 'the answer tells the reason');
		same((await partly.handle(get('/orders/zz'))).status, 404, 'unknown order');
	});
});

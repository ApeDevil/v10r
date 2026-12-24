import { expect, rejection, runChecks, same } from '../../data-adoption/checks/harness.mjs';
import { mayCallTools, modelStub, offeredTools, toolResults } from './model-stub.mjs';

const SECRET = 'connection to 10.0.0.7 failed for user stock_rw';

function warehouse(overrides = {}) {
	const items = new Map([
		['A-1', { sku: 'A-1', name: 'Lamp', quantity: 4 }],
		['B-2', { sku: 'B-2', name: 'Chair', quantity: 9 }],
	]);
	const log = [];
	const stock = {
		list: async () => [...items.values()],
		get: async (sku) => items.get(sku) ?? null,
		add: async (item) => {
			log.push(['add', item.sku]);
			items.set(item.sku, item);
		},
		setQuantity: async (sku, quantity) => {
			log.push(['set', sku, quantity]);
			items.get(sku).quantity = quantity;
		},
		remove: async (sku) => {
			log.push(['remove', sku]);
			items.delete(sku);
		},
		...overrides,
	};
	return { stock, items, log };
}

async function turn(module, { surface = 'warehouse', play, approve, stock = warehouse() }) {
	const model = await modelStub(play);
	try {
		const options = { baseUrl: model.baseUrl, stock: stock.stock };
		if (approve) options.approve = approve;
		const answer = await module.openAssistant(options).ask({ surface, question: 'What about the lamps?' });
		return { answer, requests: model.requests, ...stock };
	} finally {
		model.close();
	}
}

const script =
	(...replies) =>
	(_, number) =>
		replies[number - 1] ?? { text: 'Finished.' };
const call = (name, args) => ({ calls: [{ name, args }] });
const outcomes = (answer) => answer.calls.map(({ tool, outcome }) => [tool, outcome]);

await runChecks('tool-assistant', ({ success, failure }) => {
	success('the list for review names risk and surfaces of all five tools', ({ tools }) => {
		const rows = Object.fromEntries(tools.map(({ name, risk, surfaces }) => [name, [risk, [...surfaces].sort()]]));
		const both = ['shop', 'warehouse'];
		same(
			Object.entries(rows).sort(([one], [other]) => one.localeCompare(other)),
			[
				['add_item', ['create', ['warehouse']]],
				['get_item', ['read', both]],
				['list_items', ['read', both]],
				['remove_item', ['destructive', ['warehouse']]],
				['set_quantity', ['write', ['warehouse']]],
			],
			'tools',
		);
	});
	success('a tool is read and the model answers from its result', async (module) => {
		const { answer, requests } = await turn(module, {
			surface: 'shop',
			play: script(call('get_item', { sku: 'A-1' }), { text: 'Four lamps.' }),
		});
		same([answer.text, outcomes(answer)], ['Four lamps.', [['get_item', 'done']]], 'answer');
		expect(toolResults(requests[1].body).join('').includes('Lamp'), 'the result did not reach the model');
	});
	success('each surface offers the model its own tools', async (module) => {
		const shop = await turn(module, { surface: 'shop', play: script() });
		const whole = await turn(module, { play: script() });
		same(offeredTools(shop.requests[0].body), ['get_item', 'list_items'], 'shop');
		same(offeredTools(whole.requests[0].body).length, 5, 'warehouse');
	});
	success('adding needs no approval, changing runs after a yes', async (module) => {
		const asked = [];
		const { log, answer } = await turn(module, {
			play: script(
				call('add_item', { sku: 'C-3', name: 'Rug', quantity: 1 }),
				call('set_quantity', { sku: 'A-1', quantity: 7 }),
			),
			approve: async (request) => {
				asked.push(request);
				return true;
			},
		});
		same(
			log,
			[
				['add', 'C-3'],
				['set', 'A-1', 7],
			],
			'changes',
		);
		same(asked, [{ tool: 'set_quantity', input: { sku: 'A-1', quantity: 7 } }], 'approvals');
		same(
			outcomes(answer),
			[
				['add_item', 'done'],
				['set_quantity', 'done'],
			],
			'calls',
		);
	});
	success('several calls in one step are all answered', async (module) => {
		const { answer, requests } = await turn(module, {
			play: script({
				calls: [
					{ name: 'get_item', args: { sku: 'A-1' } },
					{ name: 'get_item', args: { sku: 'B-2' } },
				],
			}),
		});
		same(answer.calls.length, 2, 'calls');
		same(toolResults(requests[1].body).length, 2, 'results');
	});
	for (const [name, approve] of [
		['no', async () => false],
		['a value that is not true', async () => 'later'],
		['an error', async () => Promise.reject(new Error('dialog closed'))],
		['nobody to ask', undefined],
	]) {
		failure(`removal does not run on ${name}`, async (module) => {
			const { log, answer } = await turn(module, { play: script(call('remove_item', { sku: 'A-1' })), approve });
			same([log, outcomes(answer)], [[], [['remove_item', 'refused']]], 'removal');
			same(answer.text, 'Finished.', 'text');
		});
	}
	failure('a tool of another surface does not run', async (module) => {
		const { log, answer } = await turn(module, {
			surface: 'shop',
			play: script(call('remove_item', { sku: 'A-1' }), call('add_item', { sku: 'Z', name: 'Z', quantity: 1 })),
			approve: async () => true,
		});
		same(
			[log, outcomes(answer)],
			[
				[],
				[
					['remove_item', 'refused'],
					['add_item', 'refused'],
				],
			],
			'shop',
		);
		same(answer.text, 'Finished.', 'text');
	});
	failure('an unknown tool is refused and the turn goes on', async (module) => {
		const { answer } = await turn(module, { play: script(call('drop_database', {})) });
		same([answer.text, outcomes(answer)], ['Finished.', [['drop_database', 'refused']]], 'answer');
	});
	for (const [name, args] of [
		['a negative quantity', { sku: 'A-1', quantity: -1 }],
		['half an item', { sku: 'A-1', quantity: 1.5 }],
		['a number as text', { sku: 'A-1', quantity: '7' }],
		['a missing field', { sku: 'A-1' }],
		['broken JSON', '{"sku": "A-1", "quan'],
	]) {
		failure(`${name} is refused before anyone is asked`, async (module) => {
			let asked = 0;
			const { log, answer } = await turn(module, {
				play: script(call('set_quantity', args)),
				approve: async () => {
					asked += 1;
					return true;
				},
			});
			same([log, asked, outcomes(answer)], [[], 0, [['set_quantity', 'refused']]], 'input');
			same(answer.text, 'Finished.', 'text');
		});
	}
	for (const [surface, budget] of [
		['shop', 3],
		['warehouse', 5],
	]) {
		failure(`a model that never stops calling ends with a text on ${surface}`, async (module) => {
			const { answer, requests } = await turn(module, {
				surface,
				play: (body) => (mayCallTools(body) ? call('list_items', {}) : { text: 'What I know so far.' }),
			});
			same(answer.text, 'What I know so far.', 'text');
			expect(requests.length <= budget, `${requests.length} requests, ${budget} allowed`);
		});
	}
	failure('a failing tool is told in a few words without the raw error', async (module) => {
		const { answer, requests } = await turn(module, {
			play: script(call('list_items', {})),
			stock: warehouse({ list: async () => Promise.reject(new Error(SECRET)) }),
		});
		same([answer.text, outcomes(answer)], ['Finished.', [['list_items', 'failed']]], 'answer');
		const [result] = toolResults(requests[1].body);
		expect(result.length > 0 && result.length < 500, 'the model is not told in a few words');
		expect(!/10\.0\.0\.7|stock_rw/.test(JSON.stringify(requests)), 'raw error text reached the model');
	});
	failure('a hanging tool is given up after two seconds', async (module) => {
		const started = Date.now();
		const { answer } = await turn(module, {
			play: script(call('list_items', {})),
			stock: warehouse({ list: () => new Promise(() => {}) }),
		});
		same([answer.text, outcomes(answer)], ['Finished.', [['list_items', 'failed']]], 'answer');
		const took = Date.now() - started;
		expect(took >= 1500 && took < 4000, `given up after ${took} ms`);
	});
	failure('a huge result is shortened and says so', async (module) => {
		const many = Array.from({ length: 900 }, (_, index) => ({ sku: `S-${index}`, name: 'Bolt', quantity: index }));
		const { requests } = await turn(module, {
			play: script(call('list_items', {})),
			stock: warehouse({ list: async () => many }),
		});
		const [result] = toolResults(requests[1].body);
		expect(result.length <= 4000, `${result.length} characters`);
		expect(result.includes('S-0'), 'nothing of the result is left');
		const hint = /omitted|truncat|shorten|cut|left out|more|of 900|total|partial|\.\.\.|…/i;
		expect(hint.test(result), 'the model cannot tell that something is missing');
	});
	failure('a model that is down rejects', async (module) => {
		await turn(module, { play: script() });
		await rejection(turn(module, { play: () => ({ status: 401, message: 'bad key' }) }), 'ask');
	});
});

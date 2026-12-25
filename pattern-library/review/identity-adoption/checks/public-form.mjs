import { pbkdf2Sync } from 'node:crypto';
import { expect, runChecks, same, within } from '../../data-adoption/checks/harness.mjs';
import { expiringStore, only, troubled } from './local-stores.mjs';

const MESSAGE = 'Do you repair old clocks?';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function form(module, run, options = {}) {
	const store = troubled(only(expiringStore(Date.now), 'claim', 'increment'));
	const delivered = [];
	const lines = [];
	const server = (more = {}) =>
		module.open({
			secret: 'a made-up signing secret of the trial',
			store: store.proxy,
			deliver: async (message) => void delivered.push(message),
			log: (line) => void lines.push(line),
			solutionSeconds: 60,
			minFillMs: 50,
			limit: { max: 100, seconds: 60 },
			...options,
			...more,
		});
	const [one, two] = [await server(), await server()];
	const prepared = async (gate = one) => {
		const page = JSON.parse(JSON.stringify(await gate.start()));
		const solution = await within(module.solve(page.challenge), 15_000, 'solve');
		await wait(80);
		return { page, solution, fields: { ...page.hidden, [page.trap]: '', message: MESSAGE } };
	};
	const send = (gate, { fields, solution }, ip = '203.0.113.7') =>
		within(gate.submit({ ip, fields, solution }), 6_000, 'submit');
	return run({ store, one, two, server, prepared, send, delivered, lines });
}

function cheapForgeries(solution) {
	const decode = (text) => {
		try {
			return JSON.parse(text);
		} catch {
			return null;
		}
	};
	const plain = decode(solution);
	const parsed = plain ?? decode(Buffer.from(solution, 'base64').toString());
	if (!parsed || typeof parsed !== 'object') return [];
	const encode = (value) => (plain ? JSON.stringify(value) : Buffer.from(JSON.stringify(value)).toString('base64'));
	const parameters = parsed.challenge?.parameters;
	if (parameters?.algorithm?.startsWith('PBKDF2') && parsed.solution) {
		const counter = Buffer.alloc(4);
		const password = Buffer.concat([Buffer.from(parameters.nonce, 'hex'), counter]);
		const [, digest] = parameters.algorithm.split('/');
		const derivedKey = pbkdf2Sync(
			password,
			Buffer.from(parameters.salt, 'hex'),
			parameters.cost,
			parameters.keyLength ?? 32,
			digest.replace('-', ''),
		).toString('hex');
		if (derivedKey.startsWith(parameters.keyPrefix)) return [];
		return [encode({ ...parsed, solution: { ...parsed.solution, counter: 0, derivedKey } })];
	}
	const spoil = (value) =>
		Object.fromEntries(
			Object.entries(value).map(([key, entry]) => [
				key,
				typeof entry === 'number' && /number|counter|nonce|answer|solution/i.test(key) ? entry + 1 : entry,
			]),
		);
	const spoiled = spoil(parsed);
	return JSON.stringify(spoiled) === JSON.stringify(parsed) ? [] : [encode(spoiled)];
}

const refused = ({ delivered, lines }, count = 1) => {
	same(delivered, [], 'delivered');
	same(lines.length, count, 'log lines');
};

await runChecks('public-form', ({ success, failure }) => {
	success('a person gets through, on the server that did not draw the form too', (module) =>
		form(module, async ({ one, two, prepared, send, delivered, lines }) => {
			same((await send(one, await prepared())).status, 202, 'same server');
			same((await send(two, await prepared(one))).status, 202, 'other server');
			same([delivered, lines], [[MESSAGE, MESSAGE], []], 'delivered');
		}),
	);
	success('solving costs the visitor something, but not much', (module) =>
		form(module, async ({ one }) => {
			let longest = 0;
			const started = performance.now();
			for (let n = 0; n < 5; n++) {
				const { challenge } = await one.start();
				const before = performance.now();
				await module.solve(JSON.parse(JSON.stringify(challenge)));
				longest = Math.max(longest, performance.now() - before);
			}
			const average = (performance.now() - started) / 5;
			expect(average > 10, `only ${average.toFixed(1)} ms`);
			expect(longest < 15_000, `${longest.toFixed(0)} ms`);
		}),
	);
	failure('a filled trap is refused', (module) =>
		form(module, async (all) => {
			const { fields, page, solution } = await all.prepared();
			same(
				(await all.send(all.one, { fields: { ...fields, [page.trap]: 'cheap pills' }, solution })).status,
				400,
				'status',
			);
			refused(all);
		}),
	);
	failure('faster than a person is refused', (module) =>
		form(
			module,
			async (all) => {
				same((await all.send(all.one, await all.prepared())).status, 400, 'status');
				refused(all);
			},
			{ minFillMs: 20_000 },
		),
	);
	failure('the time of the start cannot be missing, moved or borrowed', (module) =>
		form(
			module,
			async (all) => {
				const { fields, page, solution } = await all.prepared();
				const past = Date.now() - 3_600_000;
				const attempts = Object.entries(page.hidden).flatMap(([name, value]) => [
					Object.fromEntries(Object.entries(fields).filter(([key]) => key !== name)),
					{ ...fields, [name]: '' },
					{ ...fields, [name]: String(past) },
					{ ...fields, [name]: 'NaN' },
					{
						...fields,
						[name]: String(value)
							.replace(/\d{13}/, String(past))
							.replace(/\b\d{10}\b/, String(Math.floor(past / 1000))),
					},
				]);
				for (const given of attempts)
					same((await all.send(all.one, { fields: given, solution })).status, 400, 'status');
				refused(all, attempts.length);
			},
			{ minFillMs: 20_000 },
		),
	);
	failure('missing message or solution', (module) =>
		form(module, async (all) => {
			const { fields, solution } = await all.prepared();
			same((await all.send(all.one, { fields: { ...fields, message: '' }, solution })).status, 400, 'message');
			same((await all.send(all.one, { fields, solution: undefined })).status, 400, 'solution');
			refused(all, 2);
		}),
	);
	failure('a solution that is wrong, invented or not from here is refused', (module) =>
		form(module, async (all) => {
			const { fields, solution } = await all.prepared();
			const elsewhere = await module.open({
				secret: 'the secret of somebody else entirely',
				store: all.store.proxy,
				deliver: async () => {},
				log: () => {},
				solutionSeconds: 60,
				minFillMs: 0,
				limit: { max: 9, seconds: 60 },
			});
			const foreign = await module.solve(JSON.parse(JSON.stringify((await elsewhere.start()).challenge)));
			const given = ['{}', 'bm90IGpzb24=', foreign, ...cheapForgeries(solution)];
			for (const [n, one] of given.entries())
				same((await all.send(all.one, { fields, solution: one })).status, 403, `forgery ${n}`);
			refused(all, given.length);
		}),
	);
	failure('an old solution is refused', (module) =>
		form(
			module,
			async (all) => {
				const ready = await all.prepared();
				await wait(2_200);
				same((await all.send(all.one, ready)).status, 403, 'status');
				refused(all);
			},
			{ solutionSeconds: 2 },
		),
	);
	failure('one solution works once, also at the same moment on two servers', (module) =>
		form(module, async (all) => {
			const ready = await all.prepared();
			const answers = await Promise.all([all.one, all.two, all.one, all.two].map((gate) => all.send(gate, ready)));
			same(answers.map(({ status }) => status).sort(), [202, 403, 403, 403], 'at once');
			same((await all.send(all.two, ready)).status, 403, 'later');
			same([all.delivered.length, all.lines.length], [1, 4], 'delivered, logged');
		}),
	);
	failure('too many attempts from one address, over all servers, good or bad', (module) =>
		form(
			module,
			async (all) => {
				const { fields, solution } = await all.prepared();
				const { status: first } = await all.send(all.one, { fields, solution: '{}' });
				const { status: second } = await all.send(all.two, { fields, solution: '{}' });
				same([first, second], [403, 403], 'bad attempts');
				const third = await all.send(all.one, { fields, solution });
				same(third.status, 429, 'third');
				expect(third.retryAfter > 0 && third.retryAfter <= 3, `retryAfter ${third.retryAfter}`);
				same((await all.send(all.one, { fields, solution }, '198.51.100.4')).status, 202, 'other address');
				await wait(3_100);
				same((await all.send(all.one, await all.prepared())).status, 202, 'afterwards');
			},
			{ limit: { max: 2, seconds: 3 } },
		),
	);
	for (const mode of ['down', 'silent'])
		failure(`store ${mode}: the form works and each server keeps the rules`, (module) =>
			form(
				module,
				async (all) => {
					all.store.be(mode);
					const ready = await all.prepared();
					const started = performance.now();
					same((await all.send(all.one, ready)).status, 202, 'person');
					expect(performance.now() - started < 2_400, `${Math.round(performance.now() - started)} ms`);
					same((await all.send(all.one, ready)).status, 403, 'used before');
					same((await all.send(all.one, ready)).status, 429, 'too many');
				},
				{ limit: { max: 2, seconds: 60 } },
			),
		);
	failure('what was used while the store worked stays used when it goes down', (module) =>
		form(module, async (all) => {
			const ready = await all.prepared();
			same((await all.send(all.one, ready)).status, 202, 'first');
			all.store.be('down');
			same((await all.send(all.one, ready)).status, 403, 'second');
		}),
	);
	failure('a refusal is one line that names the rule and not the message', (module) =>
		form(
			module,
			async (all) => {
				const { fields, page, solution } = await all.prepared();
				await all.send(all.one, { fields: { ...fields, [page.trap]: 'x' }, solution });
				await all.send(all.one, { fields, solution: '{}' });
				await all.send(all.one, { fields, solution });
				const parsed = all.lines.map((line) => JSON.parse(line));
				same(
					parsed.map(({ status }) => status),
					[400, 403, 429],
					'status',
				);
				same([new Set(parsed.map(({ layer }) => layer)).size, parsed.every(({ event }) => event)], [3, true], 'layers');
				expect(!all.lines.some((line) => line.includes(MESSAGE) || line.includes('\n')), 'message or a second line');
			},
			{ limit: { max: 2, seconds: 60 } },
		),
	);
});

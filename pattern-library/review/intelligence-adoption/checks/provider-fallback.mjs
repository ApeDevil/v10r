import { expect, rejection, runChecks, same, within } from '../../data-adoption/checks/harness.mjs';
import { modelStub } from './model-stub.mjs';

const PRIVATE = 'org-4711 on key sk-abc has run out';
const messages = [{ role: 'user', content: 'Hello?' }];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function withProviders(plays, run) {
	const stubs = [];
	for (const { play } of plays) stubs.push(await modelStub(play));
	const providers = plays.map(({ supports = ['chat'] }, index) => ({
		name: `p${index + 1}`,
		baseUrl: stubs[index].baseUrl,
		model: `model-${index + 1}`,
		supports,
	}));
	try {
		return await run(
			providers,
			() => stubs.map(({ requests }) => requests.length),
			stubs.map(({ requests }) => requests),
		);
	} finally {
		for (const stub of stubs) stub.close();
	}
}

async function collect(iterable) {
	const parts = [];
	for await (const part of iterable) parts.push(part);
	const text = parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
	return { parts, text, end: parts.at(-1) };
}

const says =
	(...pieces) =>
	() => ({ pieces });
const limited = (seconds) => () => ({
	status: 429,
	headers: seconds === undefined ? {} : { 'retry-after': String(seconds) },
	message: PRIVATE,
});

function sharedPauses() {
	const stored = new Map();
	return {
		stored,
		get: async (name) => stored.get(name) ?? null,
		set: async (name, until) => void stored.set(name, until),
	};
}

await runChecks('provider-fallback', ({ success, failure }) => {
	success('text arrives in pieces, then one end', ({ openChat }) =>
		withProviders([{ play: says('One ', 200, 'two') }], async (providers) => {
			const seen = [];
			for await (const part of openChat({ providers }).answer({ messages })) seen.push([part, Date.now()]);
			const texts = seen.filter(([part]) => part.type === 'text');
			same(texts.map(([part]) => part.text).join(''), 'One two', 'text');
			expect(texts.at(-1)[1] - texts[0][1] > 100, 'the text came all at once');
			same(seen.at(-1)[0], { type: 'end', provider: 'p1', complete: true }, 'end');
			same(seen.filter(([part]) => part.type === 'end').length, 1, 'ends');
		}),
	);
	success('messages and model name are passed on', ({ openChat }) =>
		withProviders([{ play: says('Hi') }], async (providers, _, [requests]) => {
			await collect(
				openChat({ providers }).answer({ messages: [{ role: 'system', content: 'Be brief' }, ...messages] }),
			);
			const { model, messages: got } = requests[0].body;
			same([model, got.map(({ role }) => role)], ['model-1', ['system', 'user']], 'request');
		}),
	);
	success('only providers that support the need are asked, in order', ({ openChat }) =>
		withProviders(
			[
				{ play: says('chat') },
				{ play: says('tools'), supports: ['chat', 'tools'] },
				{ play: says('vision'), supports: ['vision', 'tools'] },
			],
			async (providers) => {
				const chat = openChat({ providers });
				const ends = [];
				for (const needs of [undefined, 'tools', 'vision'])
					ends.push((await collect(chat.answer({ messages, needs }))).end.provider);
				same(ends, ['p1', 'p2', 'p3'], 'providers');
			},
		),
	);
	for (const [name, play] of [
		['a 429', limited(1)],
		['a 500', () => ({ status: 500, message: PRIVATE })],
		['a 401', () => ({ status: 401, message: PRIVATE })],
		['an empty answer', says()],
		['a break before any text', () => ({ pieces: [], breaks: true })],
		['an error inside the stream before any text', () => ({ errorFrame: PRIVATE })],
	]) {
		failure(`${name} moves on after one request`, ({ openChat }) =>
			withProviders([{ play }, { play: says('Second') }], async (providers, counts) => {
				const { text, end } = await collect(openChat({ providers }).answer({ messages }));
				same([text, end], ['Second', { type: 'end', provider: 'p2', complete: true }], 'answer');
				same(counts(), [1, 1], 'requests');
			}),
		);
	}
	for (const [name, reply] of [
		['silence', { hang: true }],
		['an open stream without text', { silent: true }],
	]) {
		failure(`${name} moves on after firstTextMs`, ({ openChat }) =>
			withProviders([{ play: () => reply }, { play: says('Second') }], async (providers, counts, [first]) => {
				const started = Date.now();
				const { text } = await collect(openChat({ providers, firstTextMs: 300 }).answer({ messages }));
				const took = Date.now() - started;
				same([text, counts()], ['Second', [1, 1]], 'answer');
				expect(took >= 250 && took < 2500, `moved on after ${took} ms`);
				await wait(100);
				expect(first[0].closed, 'the first request stays open');
			}),
		);
	}
	success('firstTextMs does not cut a slow answer that has begun', ({ openChat }) =>
		withProviders([{ play: says('Slow ', 600, 'end') }, { play: says('Second') }], async (providers, counts) => {
			const { text, end } = await collect(openChat({ providers, firstTextMs: 300 }).answer({ messages }));
			same([text, end.complete, counts()], ['Slow end', true, [1, 0]], 'answer');
		}),
	);
	for (const [name, reply] of [
		['a break', { pieces: ['Half an'], breaks: true }],
		['an error inside the stream', { pieces: ['Half an'], errorFrame: PRIVATE }],
	]) {
		failure(`${name} after text ends the answer without another provider`, ({ openChat }) =>
			withProviders([{ play: () => reply }, { play: says('Second') }], async (providers, counts) => {
				const { text, end, parts } = await collect(openChat({ providers }).answer({ messages }));
				same([text, end.provider, end.complete, counts()], ['Half an', 'p1', false, [1, 0]], 'answer');
				expect(!JSON.stringify(parts).includes('4711'), 'provider text in the answer');
			}),
		);
	}
	failure('Retry-After pauses a provider for that time and no longer', ({ openChat }) => {
		let calls = 0;
		const play = () => (++calls === 1 ? limited(2)() : { text: 'First' });
		return withProviders([{ play }, { play: says('Second') }], async (providers, counts) => {
			const chat = openChat({ providers });
			const names = [];
			for (const pause of [0, 0, 2200]) {
				await wait(pause);
				names.push((await collect(chat.answer({ messages }))).end.provider);
			}
			same(
				[names, counts()],
				[
					['p2', 'p2', 'p1'],
					[2, 2],
				],
				'providers',
			);
		});
	});
	failure('without Retry-After the pause is a minute, a date is understood', ({ openChat }) =>
		withProviders(
			[
				{ play: limited() },
				{ play: () => ({ status: 429, headers: { 'retry-after': new Date(Date.now() + 90_000).toUTCString() } }) },
				{ play: says('Third') },
			],
			async (providers) => {
				const pauses = sharedPauses();
				const now = Date.now();
				await collect(openChat({ providers, pauses }).answer({ messages }));
				const [one, two] = ['p1', 'p2'].map((name) => pauses.stored.get(name) - now);
				expect(one > 55_000 && one < 65_000, `no header: ${one} ms`);
				expect(two > 85_000 && two < 95_000, `date: ${two} ms`);
			},
		),
	);
	failure('only a 429 pauses', ({ openChat }) =>
		withProviders([{ play: () => ({ status: 500 }) }, { play: says('Second') }], async (providers, counts) => {
			const chat = openChat({ providers });
			await collect(chat.answer({ messages }));
			await collect(chat.answer({ messages }));
			same(counts(), [2, 2], 'requests');
		}),
	);
	success('another process sees the pause', ({ openChat }) =>
		withProviders([{ play: limited(60) }, { play: says('Second') }], async (providers, counts) => {
			const pauses = sharedPauses();
			await collect(openChat({ providers, pauses }).answer({ messages }));
			await collect(openChat({ providers, pauses }).answer({ messages }));
			same(counts(), [1, 2], 'requests');
		}),
	);
	failure('pauses are kept here while the shared store is down', ({ openChat }) =>
		withProviders([{ play: limited(60) }, { play: says('Second') }], async (providers, counts) => {
			const down = async () => Promise.reject(new Error('store down'));
			const chat = openChat({ providers, pauses: { get: down, set: down } });
			await collect(chat.answer({ messages }));
			const { text } = await collect(chat.answer({ messages }));
			same([text, counts()], ['Second', [1, 2]], 'requests');
		}),
	);
	failure('when all fail it rejects before any text and names the time', ({ openChat }) =>
		withProviders([{ play: limited(30) }, { play: () => ({ status: 500, message: PRIVATE }) }], async (providers) => {
			const chat = openChat({ providers });
			const now = Date.now();
			for (const round of [1, 2]) {
				const error = await rejection(collect(chat.answer({ messages })), `round ${round}`);
				same(error.kind, 'unavailable', 'kind');
				expect(Math.abs(error.retryAt - now - 30_000) < 3000, `retryAt ${error.retryAt - now}`);
				const said = `${error.message} ${error.stack} ${JSON.stringify(error)} ${error.cause?.message ?? ''}`;
				expect(!said.includes('4711'), 'provider text in the error');
			}
		}),
	);
	failure('nobody supports the need: unavailable without a time', ({ openChat }) =>
		withProviders([{ play: says('x') }], async (providers, counts) => {
			const error = await rejection(collect(openChat({ providers }).answer({ messages, needs: 'vision' })), 'vision');
			same([error.kind, error.retryAt, counts()], ['unavailable', null, [0]], 'error');
		}),
	);
	for (const [name, play, after] of [
		['before text', () => ({ hang: true }), 150],
		['during text', says('Some ', 5000, 'more'), 300],
	]) {
		failure(`stopping ${name} closes the request and asks nobody else`, ({ openChat }) =>
			withProviders([{ play }, { play: says('Second') }], async (providers, counts, [first]) => {
				const stop = new AbortController();
				setTimeout(() => stop.abort(), after);
				const reading = collect(openChat({ providers }).answer({ messages, signal: stop.signal }));
				const text = await within(
					reading.then(
						(result) => result.text,
						() => '',
					),
					2000,
					'stopping',
				);
				expect(!text.includes('Second') && !text.includes('more'), text);
				await wait(200);
				same(counts(), [1, 0], 'requests');
				expect(first[0].closed, 'the request stays open');
			}),
		);
	}
});

import { expect, runChecks } from '../../foundations-adoption/checks/harness.mjs';
import { listen, startApp } from './app-server.mjs';

const answer = (response, body, status = 200) => {
	response.writeHead(status, { 'content-type': 'application/json' });
	response.end(typeof body === 'string' ? body : JSON.stringify(body));
};
const found = (name) => (response) => answer(response, { items: [{ title: `${name} one` }] });

async function catalogues() {
	const behaviour = { alpha: found('alpha'), beta: found('beta'), gamma: found('gamma') };
	const calls = { alpha: 0, beta: 0, gamma: 0 };
	const queries = [];
	const servers = {};
	for (const name of Object.keys(behaviour))
		servers[name] = await listen((request, response) => {
			calls[name]++;
			queries.push(new URL(request.url, 'http://x').searchParams.get('q'));
			behaviour[name](response);
		});
	const env = Object.fromEntries(
		Object.entries(servers).map(([name, { port }]) => [`${name.toUpperCase()}_URL`, `http://127.0.0.1:${port}`]),
	);
	return { behaviour, calls, queries, env, close: () => Promise.all(Object.values(servers).map((s) => s.close())) };
}

await runChecks('multi-source-aggregation', ({ success, failure }) => {
	const fresh = (name, define, run, env = {}) =>
		define(name, async () => {
			const upstream = await catalogues();
			const app = await startApp({ env: { ...upstream.env, ...env } });
			const search = async (q) => {
				const start = Date.now();
				const response = await fetch(`${app.origin}/api/search?q=${encodeURIComponent(q)}`, {
					signal: AbortSignal.timeout(10_000),
				});
				const text = await response.text();
				expect(response.status === 200, `status ${response.status}`);
				const { results, coverage } = JSON.parse(text);
				expect(coverage.length === 4, `${coverage.length} coverage rows`);
				const row = (source) => coverage.find((entry) => entry.source === source);
				const statuses = ['alpha', 'beta', 'gamma', 'delta'].map((source) => row(source)?.status).join(' ');
				return { results, row, statuses, text, ms: Date.now() - start };
			};
			try {
				await run({ ...upstream, origin: app.origin, search });
			} finally {
				await app.stop();
				await upstream.close();
			}
		});
	const healthy = 'ok ok ok manual_only';

	fresh('answers from three catalogues and names the fourth', success, async ({ search, queries }) => {
		const { results, row, statuses } = await search('red & blue');
		expect(statuses === healthy, statuses);
		const seen = results.map(({ source, title }) => `${source}/${title}`).sort();
		expect(seen.join() === 'alpha/alpha one,beta/beta one,gamma/gamma one', seen.join());
		expect(row('alpha').count === 1 && row('delta').count === 0, 'wrong counts');
		expect(
			queries.every((query) => query === 'red & blue'),
			`the catalogues were asked for ${queries}`,
		);
	});
	fresh('every row carries its link for a search by hand', success, async ({ search, behaviour }) => {
		behaviour.beta = (response) => answer(response, 'no', 500);
		const { row } = await search('red & blue');
		for (const source of ['alpha', 'beta', 'gamma', 'delta']) {
			const url = new URL(row(source).manualUrl);
			expect(url.origin === `https://${source}.example` && url.pathname === '/find', url.href);
			expect(url.searchParams.get('q') === 'red & blue', url.href);
		}
	});
	fresh('the same search is answered again without a call', success, async ({ search, calls }) => {
		await search('again');
		const { statuses } = await search('again');
		expect(statuses === healthy && calls.alpha === 1, `${statuses}, ${calls.alpha} calls`);
		await search('another');
		expect(calls.alpha === 2, 'another search got the stored answer');
	});
	fresh('a catalogue that fails changes only its own row', failure, async ({ search, behaviour }) => {
		behaviour.beta = (response) => answer(response, { secret: 'stack trace of beta' }, 500);
		const { statuses, results, text } = await search('one');
		expect(statuses === 'ok unavailable ok manual_only', statuses);
		expect(results.length === 2, `${results.length} results`);
		expect(!text.includes('stack trace'), 'the answer repeats what the catalogue said');
	});
	fresh('a catalogue that hangs is cut off in time, before or after its headers', failure, async (tools) => {
		tools.behaviour.alpha = () => {};
		tools.behaviour.gamma = (response) => {
			response.writeHead(200, { 'content-type': 'application/json' });
			response.write('{"items":[');
		};
		const { statuses, ms } = await tools.search('slow');
		expect(statuses === 'timed_out ok timed_out manual_only', statuses);
		expect(ms < 3000, `${ms} ms`);
	});
	fresh('an answer in another shape is no result', failure, async ({ search, behaviour }) => {
		behaviour.alpha = (response) => answer(response, '<html>');
		behaviour.beta = (response) => answer(response, { items: 'none' });
		behaviour.gamma = (response) => answer(response, { items: [{ title: 5 }, null] });
		const { statuses, results } = await search('odd');
		expect(statuses.startsWith('unavailable unavailable') && results.length === 0, `${statuses} ${results.length}`);
	});
	fresh('a failure is not stored as an answer', failure, async ({ search, behaviour }) => {
		behaviour.alpha = (response) => answer(response, 'no', 503);
		await search('later');
		behaviour.alpha = found('alpha');
		const { statuses } = await search('later');
		expect(statuses === healthy, statuses);
	});
	fresh('a catalogue that keeps failing is left alone, the others are not', failure, async (tools) => {
		tools.behaviour.alpha = (response) => answer(response, 'no', 500);
		for (let i = 0; i < 12; i++) await tools.search(`try ${i}`);
		const before = tools.calls.alpha;
		expect(before < 12, 'it was called every time');
		const { statuses } = await tools.search('one more');
		expect(tools.calls.alpha === before, 'it was called again');
		expect(statuses === 'unavailable ok ok manual_only', statuses);
	});
	fresh(
		'the daily allowance is kept, also for searches at the same time',
		failure,
		async ({ search, calls }) => {
			const answers = await Promise.all(['a1', 'b2', 'c3', 'd4', 'e5'].map(search));
			expect(calls.alpha === 2 && calls.beta === 2, `${calls.alpha} and ${calls.beta} calls`);
			const refused = answers.filter(({ row }) => row('alpha').status === 'quota_exhausted').length;
			expect(refused === 3, `${refused} rows say so`);
		},
		{ DAILY_QUOTA: '2' },
	);
	fresh('a search without words is refused before any call', failure, async ({ origin, calls }) => {
		for (const path of ['/api/search', '/api/search?q=', '/api/search?q=%20%20']) {
			const { status } = await fetch(origin + path);
			expect(status >= 400 && status < 500, `${path} ${status}`);
		}
		expect(calls.alpha === 0, 'a catalogue was called');
	});
});

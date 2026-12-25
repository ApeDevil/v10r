import { expect, rejection, same, within } from '../../data-adoption/checks/harness.mjs';
import { runChecks } from './run-checks.mjs';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const job = (change = {}) => ({
	owner: 'ann',
	document: 'plan',
	revision: 1,
	options: { size: 'A4', margin: { top: 1, left: 2 } },
	...change,
});

function renderer() {
	const runs = [];
	const render = (asked, signal) => {
		const { promise, resolve, reject } = Promise.withResolvers();
		runs.push({ job: asked, signal, finish: (text = 'pdf') => resolve(new TextEncoder().encode(text)), fail: reject });
		return promise;
	};
	return { runs, render };
}
const text = (bytes) => new TextDecoder().decode(bytes);
const open = (openExports, maxRunning) => {
	const { runs, render } = renderer();
	return { runs, exports: openExports({ maxRunning, render }) };
};
async function until(condition, message) {
	for (let turn = 0; turn < 100; turn++) {
		if (condition()) return;
		await pause(5);
	}
	throw new Error(message);
}

runChecks('expensive-exports', { entry: 'dist/index.js' }, ({ success, failure }) => {
	success('ten equal requests share one rendering, whatever the property order', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 2);
		const waiting = Array.from({ length: 10 }, (_, index) =>
			exports.request(
				index % 2
					? job()
					: { options: { margin: { left: 2, top: 1 }, size: 'A4' }, revision: 1, document: 'plan', owner: 'ann' },
			),
		);
		await until(() => runs.length > 0, 'nothing was rendered');
		await pause(20);
		same([runs.length, exports.running], [1, 1], 'renderings');
		runs[0].finish();
		same([...new Set((await Promise.all(waiting)).map(text))], ['pdf'], 'answers');
		await pause(5);
		same(exports.running, 0, 'running afterwards');
	});
	success('any difference is another rendering', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 20);
		const jobs = [
			job(),
			job({ owner: 'bob' }),
			job({ document: 'plan2' }),
			job({ revision: 2 }),
			job({ options: { size: 'A4', margin: { top: 2, left: 1 } } }),
			job({ options: { size: 'A4' } }),
			job({ options: {} }),
			job({ options: { size: 'A4', margin: [1, 2] } }),
			job({ owner: 'ann:plan', document: '1' }),
			job({ owner: 'ann', document: 'plan:1' }),
			job({ owner: 'ann","plan', document: '' }),
		];
		const waiting = jobs.map((one) => exports.request(one));
		await until(() => runs.length >= jobs.length, `only ${runs.length} renderings`);
		for (const [index, run] of runs.entries()) run.finish(`pdf ${index}`);
		same(new Set((await Promise.all(waiting)).map(text)).size, jobs.length, 'answers');
	});
	success('joining is possible when everything is busy', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 1);
		const one = exports.request(job());
		await until(() => runs.length === 1, 'nothing was rendered');
		const joined = exports.request(job());
		runs[0].finish();
		same([text(await one), text(await joined)], ['pdf', 'pdf'], 'answers');
	});
	success('requests in the same instant never exceed the limit', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 3);
		const answers = Array.from({ length: 30 }, (_, index) => exports.request(job({ revision: index % 10 })));
		const settled = Promise.allSettled(answers);
		await until(() => runs.length >= 3, 'too few renderings');
		await pause(30);
		same([runs.length, exports.running], [3, 3], 'renderings');
		for (const run of runs) run.finish();
		const results = await settled;
		same(results.filter(({ status }) => status === 'fulfilled').length, 9, 'served');
		expect(
			results.every(({ status, reason }) => status === 'fulfilled' || reason.kind === 'busy'),
			'another reason than busy',
		);
	});
	failure('over the limit it is refused at once and nothing starts later', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 1);
		const one = exports.request(job());
		await until(() => runs.length === 1, 'nothing was rendered');
		const error = await within(rejection(exports.request(job({ revision: 2 })), 'second'), 200, 'refusal');
		same(error.kind, 'busy', 'kind');
		runs[0].finish();
		await one;
		await pause(30);
		same(runs.length, 1, 'renderings');
	});
	failure('a failure reaches everybody, frees the place and is not remembered', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 1);
		const waiting = [exports.request(job()), exports.request(job())].map((one) => rejection(one, 'request'));
		await until(() => runs.length === 1, 'nothing was rendered');
		runs[0].fail(new Error('font missing'));
		same(
			(await Promise.all(waiting)).map(({ message }) => message),
			['font missing', 'font missing'],
			'reasons',
		);
		await pause(5);
		same(exports.running, 0, 'running');
		const next = exports.request(job());
		await until(() => runs.length === 2, 'no new rendering');
		runs[1].finish('better');
		same(text(await next), 'better', 'next');
	});
	failure('a renderer that throws at once is a failure like any other', async ({ openExports }) => {
		let broken = true;
		const exports = openExports({
			maxRunning: 1,
			render: () => {
				if (broken) throw new Error('no renderer');
				return Promise.resolve(new Uint8Array([1]));
			},
		});
		same((await rejection((async () => exports.request(job()))(), 'request')).message, 'no renderer', 'reason');
		await pause(5);
		broken = false;
		same([...(await exports.request(job()))], [1], 'next');
	});
	failure('one who leaves does not stop the others', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 1);
		const leaving = new AbortController();
		const reason = new Error('tab closed');
		const one = rejection(exports.request(job(), leaving.signal), 'the one who left');
		const other = exports.request(job());
		await until(() => runs.length === 1, 'nothing was rendered');
		leaving.abort(reason);
		expect((await within(one, 200, 'leaving')) === reason, 'not the reason of the signal');
		expect(!runs[0].signal.aborted, 'the rendering was stopped');
		runs[0].finish();
		same(text(await other), 'pdf', 'the other');
	});
	failure(
		'when the last one leaves the rendering is told to stop, keeps its place until it ends, and is not joined',
		async ({ openExports }) => {
			const { runs, exports } = open(openExports, 1);
			const [first, second] = [new AbortController(), new AbortController()];
			const left = [first, second].map(({ signal }) => rejection(exports.request(job(), signal), 'left'));
			await until(() => runs.length === 1, 'nothing was rendered');
			first.abort(new Error('one'));
			second.abort(new Error('two'));
			await within(Promise.all(left), 200, 'leaving');
			expect(runs[0].signal.aborted, 'the rendering was not told to stop');
			same(exports.running, 1, 'running while it has not ended');
			same(
				(await within(rejection(exports.request(job()), 'too early'), 200, 'too early')).kind,
				'busy',
				'the same job meanwhile',
			);
			runs[0].fail(new Error('stopped'));
			await until(() => exports.running === 0, 'the place was not given back');
			const next = exports.request(job());
			await until(() => runs.length === 2, 'no new rendering');
			runs[1].finish('new');
			same(text(await next), 'new', 'next');
		},
	);
	failure(
		'with a free place, the same job starts anew beside the one that was told to stop',
		async ({ openExports }) => {
			const { runs, exports } = open(openExports, 2);
			const leaving = new AbortController();
			const left = rejection(exports.request(job(), leaving.signal), 'left');
			await until(() => runs.length === 1, 'nothing was rendered');
			leaving.abort(new Error('gone'));
			await left;
			const next = exports.request(job());
			await until(() => runs.length === 2, 'no new rendering');
			runs[0].finish('half');
			await pause(10);
			const joined = exports.request(job());
			await pause(10);
			same([runs.length, exports.running], [2, 1], 'renderings and places');
			runs[1].finish('whole');
			same([text(await next), text(await joined)], ['whole', 'whole'], 'answers');
		},
	);
	failure('a request that is already given up starts nothing', async ({ openExports }) => {
		const { runs, exports } = open(openExports, 1);
		await rejection((async () => exports.request(job(), AbortSignal.abort(new Error('gone'))))(), 'given up');
		await pause(20);
		expect(runs.length === 0 || runs[0].signal.aborted, 'a rendering goes on for nobody');
		if (runs[0]) runs[0].fail(new Error('stopped'));
		await until(() => exports.running === 0, 'the place was not given back');
	});
	failure('nothing is kept after many jobs', async ({ openExports }) => {
		const exports = openExports({ maxRunning: 1, render: async () => new Uint8Array(1_000_000) });
		for (let revision = 0; revision < 400; revision++) await exports.request(job({ revision }));
		globalThis.gc?.();
		expect(
			process.memoryUsage().arrayBuffers < 200_000_000,
			`${process.memoryUsage().arrayBuffers} bytes are still held`,
		);
	});
});

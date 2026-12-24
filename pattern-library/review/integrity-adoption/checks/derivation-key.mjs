import { expect, rejection, runChecks, same } from '../../data-adoption/checks/harness.mjs';

function memory() {
	const rows = new Map();
	const store = {
		rows,
		breaksAfter: Number.POSITIVE_INFINITY,
		puts: 0,
		get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
		async put(id, row) {
			if (++store.puts > store.breaksAfter) throw new Error('store down');
			rows.set(id, structuredClone(row));
		},
		remove: async (id) => void rows.delete(id),
		ids: async () => [...rows.keys()],
	};
	return store;
}
const maker = (version = 1, name = 'digest') => {
	const transform = {
		name,
		version,
		runs: [],
		fails: new Set(),
		async run({ title, text, settings }) {
			transform.runs.push(title);
			await transform.during?.(title);
			if (transform.fails.has(title)) throw new Error('refused');
			return `${name}${version}[${title}|${text}|${settings.model}]`;
		},
	};
	return transform;
};
const settings = { model: 'm-2', length: { max: 200, unit: 'words' } };
const papers = () => [
	{ id: 'a', title: 'Apples', text: 'red' },
	{ id: 'b', title: 'Boats', text: 'blue' },
	{ id: 'c', title: 'Cups', text: 'white' },
];
const all = ['a', 'b', 'c'];
const outcome = (report) =>
	Object.fromEntries(['made', 'kept', 'failed', 'removed'].map((part) => [part, [...report[part]].sort()]));

runChecks('derivation-key', ({ success, failure }) => {
	success('makes each digest once, then keeps it', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		same(
			outcome(await openDigests({ store, transform, settings }).sync(papers())),
			{ made: all, kept: [], failed: [], removed: [] },
			'first',
		);
		same(
			outcome(await openDigests({ store, transform, settings }).sync(papers())),
			{ made: [], kept: all, failed: [], removed: [] },
			'second',
		);
		same(transform.runs.length, 3, 'runs');
		same(
			await openDigests({ store, transform, settings }).digest(papers()[0]),
			'digest1[Apples|red|m-2]',
			'digest',
		);
	});
	success('a changed text or title is made again, alone', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		const digests = openDigests({ store, transform, settings });
		await digests.sync(papers());
		const next = papers();
		next[0].text = 'green';
		next[1].title = 'Ships';
		same(outcome(await digests.sync(next)), { made: ['a', 'b'], kept: ['c'], failed: [], removed: [] }, 'report');
		same(await digests.digest(next[1]), 'digest1[Ships|blue|m-2]', 'digest');
	});
	success('settings in another order change nothing', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		await openDigests({ store, transform, settings }).sync(papers());
		const turned = { length: { unit: 'words', max: 200 }, model: 'm-2' };
		same((await openDigests({ store, transform, settings: turned }).sync(papers())).made, [], 'made');
	});
	success('digests of documents that are gone are removed', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		const digests = openDigests({ store, transform, settings });
		await digests.sync(papers());
		same((await digests.sync(papers().slice(1))).removed, ['a'], 'removed');
		same([...store.rows.keys()].sort(), ['b', 'c'], 'rows');
	});
	failure('a new version of the code makes everything out of date', async ({ openDigests }) => {
		const store = memory();
		await openDigests({ store, transform: maker(1), settings }).sync(papers());
		const digests = openDigests({ store, transform: maker(2), settings });
		same(await digests.digest(papers()[0]), null, 'before the sync');
		same((await digests.sync(papers())).made.sort(), all, 'made');
		same(await digests.digest(papers()[0]), 'digest2[Apples|red|m-2]', 'after the sync');
	});
	failure('a changed setting deep inside makes everything out of date', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		await openDigests({ store, transform, settings }).sync(papers());
		const other = { model: 'm-2', length: { max: 100, unit: 'words' } };
		const digests = openDigests({ store, transform, settings: other });
		same(await digests.digest(papers()[0]), null, 'before the sync');
		same((await digests.sync(papers())).made.sort(), all, 'made');
	});
	failure('text that moves between title and body is a change', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		const digests = openDigests({ store, transform, settings });
		for (const [before, after] of [
			[
				['ab', 'c'],
				['a', 'bc'],
			],
			[
				['x\ny', 'z'],
				['x', 'y\nz'],
			],
			[
				['p","q', 'r'],
				['p', 'q","r'],
			],
			[
				['m|n', 'o'],
				['m', 'n|o'],
			],
		]) {
			await digests.sync([{ id: 'a', title: before[0], text: before[1] }]);
			const moved = { id: 'a', title: after[0], text: after[1] };
			same(await digests.digest(moved), null, `${JSON.stringify(before)} read as ${JSON.stringify(after)}`);
			same((await digests.sync([moved])).made, ['a'], 'made');
		}
	});
	failure('a row without a key is out of date', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		store.rows.set('a', { key: null, digest: 'from long ago' });
		const digests = openDigests({ store, transform, settings });
		same(await digests.digest(papers()[0]), null, 'before the sync');
		same((await digests.sync(papers().slice(0, 1))).made, ['a'], 'made');
	});
	failure('a failure is reported, serves nothing old, and is tried again', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		const digests = openDigests({ store, transform, settings });
		await digests.sync(papers());
		const next = papers();
		next[1].text = 'dark blue';
		transform.fails.add('Boats');
		same(outcome(await digests.sync(next)), { made: [], kept: ['a', 'c'], failed: ['b'], removed: [] }, 'report');
		same(await digests.digest(next[1]), null, 'the failed one');
		transform.fails.clear();
		same((await digests.sync(next)).made, ['b'], 'tried again');
		same(await digests.digest(next[1]), 'digest1[Boats|dark blue|m-2]', 'digest');
	});
	failure('when the store fails, the next sync goes on', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		const digests = openDigests({ store, transform, settings });
		store.breaksAfter = 1;
		await rejection(digests.sync(papers()), 'a store that is down');
		store.breaksAfter = Number.POSITIVE_INFINITY;
		const finished = store.rows.size;
		expect(finished >= 1, 'nothing was kept');
		const report = await digests.sync(papers());
		same([report.kept.length, report.made.length], [finished, 3 - finished], 'kept and made');
		for (const paper of papers())
			same(await digests.digest(paper), `digest1[${paper.title}|${paper.text}|m-2]`, paper.id);
	});
	failure('a document edited while its digest is made stays out of date', async ({ openDigests }) => {
		const [store, transform] = [memory(), maker()];
		const digests = openDigests({ store, transform, settings });
		const [paper] = papers();
		transform.during = () => {
			paper.text = 'golden';
		};
		await digests.sync([paper]);
		transform.during = undefined;
		same(await digests.digest(paper), null, 'after the edit');
		same((await digests.sync([paper])).made, ['a'], 'made');
		same(await digests.digest(paper), 'digest1[Apples|golden|m-2]', 'digest');
	});
	failure('another transform with the same version does not share digests', async ({ openDigests }) => {
		const store = memory();
		await openDigests({ store, transform: maker(1, 'digest'), settings }).sync(papers());
		same(
			await openDigests({ store, transform: maker(1, 'outline'), settings }).digest(papers()[0]),
			null,
			'digest',
		);
	});
});

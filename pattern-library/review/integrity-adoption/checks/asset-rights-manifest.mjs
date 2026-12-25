import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, runChecks, same } from '../../data-adoption/checks/harness.mjs';

const source = 'https://example.org/asset';
const owners = () => [
	{
		module: 'models',
		assets: [
			{ file: 'models/fox.glb', author: 'Ann Example', license: 'CC-BY-4.0', source },
			{ file: 'models/deep/tree.glb', author: 'Bob Example', license: 'CC0-1.0', source },
		],
	},
	{
		module: 'photos',
		assets: [
			{ file: 'photos/moon.jpg', author: 'Space Agency', license: 'LicenseRef-PublicDomain', source },
			{ file: 'photos/city.jpg', author: 'Cy Example', license: 'CC-BY-SA-2.0', source },
		],
	},
	{ module: 'fonts', assets: [{ file: 'fonts/read.woff2', author: 'Type House', license: 'OFL-1.1', source }] },
];
const FILES = [
	'models/fox.glb',
	'models/deep/tree.glb',
	'photos/moon.jpg',
	'photos/city.jpg',
	'fonts/read.woff2',
	'logo.svg',
];
const add = async (folder, file) => {
	await mkdir(dirname(join(folder, file)), { recursive: true });
	await writeFile(join(folder, file), 'x');
};
async function assets() {
	const folder = await mkdtemp(join(tmpdir(), 'assets-'));
	for (const file of FILES) await add(folder, file);
	return { folder, owners: owners(), own: ['logo.svg'] };
}
const found = ({ problems }) => problems.map(({ file, problem }) => `${file}: ${problem}`).sort();

async function reports({ check }, spoil, wanted) {
	const given = await assets();
	await spoil(given);
	const result = await check(given);
	same([result.ok, found(result)], [false, [...wanted].sort()], 'result');
	await rm(given.folder, { recursive: true });
}

runChecks('asset-rights-manifest', ({ success, failure }) => {
	success('a complete folder is fine', async ({ check }) => {
		const given = await assets();
		same(await check(given), { ok: true, problems: [] }, 'result');
		await rm(given.folder, { recursive: true });
	});
	success('credits are derived from the owners, sorted and readable', ({ credits }) => {
		const lines = credits(owners());
		same(
			lines.map(({ file }) => file),
			['fonts/read.woff2', 'models/deep/tree.glb', 'models/fox.glb', 'photos/city.jpg', 'photos/moon.jpg'],
			'files',
		);
		const by = Object.fromEntries(lines.map((entry) => [entry.file, entry]));
		expect(/Ann Example/.test(by['models/fox.glb'].line), 'the author is missing');
		expect(/\bCC BY 4\.0\b/.test(by['models/fox.glb'].line), by['models/fox.glb'].line);
		expect(/\bCC BY-SA 2\.0\b/.test(by['photos/city.jpg'].line), by['photos/city.jpg'].line);
		expect(/\bCC0 1\.0\b/.test(by['models/deep/tree.glb'].line), by['models/deep/tree.glb'].line);
		expect(!/LicenseRef/.test(by['photos/moon.jpg'].line), by['photos/moon.jpg'].line);
		expect(
			lines.every((entry) => entry.source === source && !entry.line.includes('\n')),
			'source or line',
		);
	});
	success('attribution is true exactly where the license demands it', ({ credits }) => {
		const asked = credits([
			{
				module: 'all',
				assets: ['CC-BY-4.0', 'CC-BY-SA-2.0', 'CC-BY-NC-ND-3.0', 'CC0-1.0', 'LicenseRef-PublicDomain'].map(
					(license, index) => ({ file: `${index}`, author: 'A', license, source }),
				),
			},
		]).map(({ attribution }) => attribution);
		same(asked, [true, true, true, false, false], 'attribution');
	});
	success('single agreements are allowed as LicenseRef', async ({ check }) => {
		const given = await assets();
		given.owners[2].assets[0].license = 'LicenseRef-TypeHouse-2026';
		same((await check(given)).ok, true, 'ok');
		await rm(given.folder, { recursive: true });
	});
	failure('a file without a record, also deep inside', (module) =>
		reports(module, ({ folder }) => add(folder, 'models/deep/er/new.glb'), ['models/deep/er/new.glb: no record']),
	);
	failure('a record for a file that is gone', (module) =>
		reports(module, ({ folder }) => unlink(join(folder, 'photos/moon.jpg')), ['photos/moon.jpg: no file']),
	);
	failure('two records for one file, from two modules', (module) =>
		reports(module, ({ owners: all }) => all[2].assets.push({ ...all[0].assets[0], author: 'Someone else' }), [
			'models/fox.glb: several records',
		]),
	);
	failure('records that cannot be right', async (module) => {
		for (const wrong of [
			{ author: '  ' },
			{ license: 'free to use' },
			{ license: '' },
			{ license: 'CC BY 4.0' },
			{ source: 'http://example.org/asset' },
			{ source: 'found on the web' },
			{ source: 'javascript:alert(1)' },
		])
			await reports(module, ({ owners: all }) => Object.assign(all[0].assets[0], wrong), [
				'models/fox.glb: bad record',
			]);
	});
	failure('an exemption that is no longer needed', async (module) => {
		await reports(module, ({ own }) => own.push('old-logo.svg'), ['old-logo.svg: stale exemption']);
		await reports(module, ({ own }) => own.push('models/fox.glb'), ['models/fox.glb: stale exemption']);
	});
	failure('a second statement of authors or licenses beside the files', async (module) => {
		for (const file of ['models/CREDITS.md', 'LICENSE.txt', 'photos/deep/attribution.txt'])
			await reports(module, ({ folder }) => add(folder, file), [`${file}: second copy`]);
	});
	failure('an empty or missing folder is not green', async ({ check }) => {
		const empty = await mkdtemp(join(tmpdir(), 'empty-'));
		for (const folder of [empty, join(empty, 'nowhere')])
			for (const all of [owners(), []])
				same(
					await (async () => check({ folder, owners: all, own: [] }))().then(
						({ ok }) => ok,
						() => false,
					),
					false,
					'ok',
				);
		await rm(empty, { recursive: true });
	});
	failure('several faults at once are all named', (module) =>
		reports(
			module,
			async ({ folder, owners: all, own }) => {
				await add(folder, 'stray.png');
				await unlink(join(folder, 'fonts/read.woff2'));
				all[1].assets[1].license = 'whatever';
				own.push('gone.svg');
			},
			['fonts/read.woff2: no file', 'gone.svg: stale exemption', 'photos/city.jpg: bad record', 'stray.png: no record'],
		),
	);
});

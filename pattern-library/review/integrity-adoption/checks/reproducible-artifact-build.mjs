import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, runChecks, same } from '../../data-adoption/checks/harness.mjs';

const PINNED = `docker.io/library/rust:1.97@sha256:${'8e'.repeat(32)}`;
const put = async (root, path, text) => {
	await mkdir(dirname(join(root, path)), { recursive: true });
	await writeFile(join(root, path), text);
};
const NOTES = {
	'notes/zebra.txt': 'Zebra\nBlack and white.',
	'notes/Apple.txt': 'Apple & <b>pear</b>\n"Quotes" & <script>alert(1)</script>',
	'notes/übung.txt': 'Übung\nmacht den Meister',
};
async function project({ build, seal }, notes = Object.entries(NOTES)) {
	const root = await mkdtemp(join(tmpdir(), 'artifact-'));
	for (const [path, text] of notes) await put(root, path, text);
	await put(root, 'tool/src/lib.rs', 'fn main() {}');
	await put(root, 'tool/src/deep/part.rs', 'fn part() {}');
	await put(root, 'tool/bin/tool.wasm', Buffer.from([0, 255, 1, 254]));
	await build(root);
	await seal(root, { toolchain: PINNED });
	return root;
}
async function content(root, folder = '.') {
	const files = {};
	for (const entry of await readdir(join(root, folder), { withFileTypes: true, recursive: true })) {
		if (!entry.isFile()) continue;
		const path = join(entry.parentPath, entry.name);
		files[path.slice(root.length + 1)] = (await readFile(path)).toString('hex');
	}
	return Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
}
const found = ({ problems }) => problems.map(({ path, problem }) => `${path} ${problem}`).sort();

async function reports(module, spoil, wanted) {
	const root = await project(module);
	await spoil(root);
	const result = await module.check(root);
	same([result.ok, found(result)], [false, [...wanted].sort()], 'result');
	for (const problem of wanted) {
		const path = problem.slice(0, problem.lastIndexOf(' '));
		expect(!(path in result.proofs), `${path} has a problem and a proof`);
	}
	await rm(root, { recursive: true });
}

runChecks('reproducible-artifact-build', ({ success, failure }) => {
	success('a fresh project is fine, and each file says what was shown', async (module) => {
		const root = await project(module);
		const { ok, problems, proofs } = await module.check(root);
		same([ok, problems], [true, []], 'result');
		same(
			Object.entries(proofs).sort(([a], [b]) => (a < b ? -1 : 1)),
			[
				['site/Apple.html', 'rebuilt'],
				['site/index.json', 'rebuilt'],
				['site/zebra.html', 'rebuilt'],
				['site/übung.html', 'rebuilt'],
				['tool/bin/tool.wasm', 'recorded'],
			],
			'proofs',
		);
		await rm(root, { recursive: true });
	});
	success('pages show title and text, with every character safe', async (module) => {
		const root = await project(module);
		const page = await readFile(join(root, 'site/Apple.html'), 'utf8');
		expect(!/<script>|<b>/.test(page), 'the note became markup');
		expect(/alert\(1\)/.test(page) && /pear/.test(page), 'the text is not on the page');
		const index = await readFile(join(root, 'site/index.json'), 'utf8');
		expect(
			['Zebra', 'Übung', 'Apple'].every((title) => index.includes(title)),
			'a title is not in the index',
		);
		await rm(root, { recursive: true });
	});
	success('the same sources give the same bytes: other folder, order, day and language', async (module) => {
		const first = await project(module);
		const RealDate = globalThis.Date;
		const compare = String.prototype.localeCompare;
		globalThis.Date = class extends RealDate {
			constructor(...given) {
				super(...(given.length ? given : [RealDate.now() + 9e10]));
			}
			static now() {
				return RealDate.now() + 9e10;
			}
		};
		String.prototype.localeCompare = function (other) {
			return -compare.call(this, other);
		};
		try {
			const second = await project(module, Object.entries(NOTES).reverse());
			for (const folder of ['site', 'tool'])
				same(
					Object.entries(await content(second)).filter(([path]) => path.startsWith(folder)),
					Object.entries(await content(first)).filter(([path]) => path.startsWith(folder)),
					folder,
				);
			same((await module.check(second)).ok, true, 'check on the other day');
			await rm(second, { recursive: true });
		} finally {
			globalThis.Date = RealDate;
			String.prototype.localeCompare = compare;
		}
		await rm(first, { recursive: true });
	});
	success('a moved copy of the project is still fine', async (module) => {
		const root = await project(module);
		const copy = `${root}-copy`;
		await cp(root, copy, { recursive: true });
		await rm(root, { recursive: true });
		same((await module.check(copy)).ok, true, 'ok');
		await rm(copy, { recursive: true });
	});
	success('building again removes the page of a deleted note', async (module) => {
		const root = await project(module);
		await unlink(join(root, 'notes/zebra.txt'));
		await module.build(root);
		same((await module.check(root)).ok, true, 'ok');
		await rm(root, { recursive: true });
	});
	failure('the check changes nothing, also when it finds something', async (module) => {
		const root = await project(module);
		await put(root, 'site/zebra.html', 'by hand');
		await unlink(join(root, 'site/Apple.html'));
		const before = await content(root);
		const { mtimeMs } = await stat(join(root, 'site/index.json'));
		await module.check(root);
		same(await content(root), before, 'files');
		same((await stat(join(root, 'site/index.json'))).mtimeMs, mtimeMs, 'time of a file');
		await rm(root, { recursive: true });
	});
	failure('a page changed by hand', (module) =>
		reports(module, (root) => put(root, 'site/zebra.html', 'by hand'), ['site/zebra.html changed']),
	);
	failure('a note changed without building', (module) =>
		reports(module, (root) => put(root, 'notes/zebra.txt', 'Zebra\nStriped.'), ['site/zebra.html changed']),
	);
	failure('a missing page and a page without a note', (module) =>
		reports(
			module,
			async (root) => {
				await unlink(join(root, 'site/Apple.html'));
				await put(root, 'site/ghost.html', 'boo');
			},
			['site/Apple.html missing', 'site/ghost.html unexpected'],
		),
	);
	failure('a renamed note', (module) =>
		reports(module, (root) => rename(join(root, 'notes/zebra.txt'), join(root, 'notes/zoo.txt')), [
			'site/index.json changed',
			'site/zebra.html unexpected',
			'site/zoo.html missing',
		]),
	);
	failure('a changed compiled file, one byte beyond text', (module) =>
		reports(module, (root) => put(root, 'tool/bin/tool.wasm', Buffer.from([0, 255, 1, 253])), [
			'tool/bin/tool.wasm changed',
		]),
	);
	failure('a changed source of the compiled file, also deep inside', async (module) => {
		const root = await project(module);
		await put(root, 'tool/src/deep/part.rs', 'fn part() { evil() }');
		const result = await module.check(root);
		expect(!result.ok && found(result).includes('tool/src/deep/part.rs changed'), `found ${found(result)}`);
		await rm(root, { recursive: true });
	});
	failure('sources and compiled files that came or went after sealing', async (module) => {
		const root = await project(module);
		await put(root, 'tool/src/new.rs', 'fn new() {}');
		await put(root, 'tool/bin/extra.wasm', 'x');
		await unlink(join(root, 'tool/src/lib.rs'));
		const names = found(await module.check(root));
		for (const wanted of ['tool/src/new.rs unexpected', 'tool/bin/extra.wasm unexpected', 'tool/src/lib.rs missing'])
			expect(names.includes(wanted), `no "${wanted}" in ${names}`);
		await rm(root, { recursive: true });
	});
	failure('a compiler named by tag only', async (module) => {
		for (const toolchain of ['docker.io/library/rust:1.97', 'rust:latest', 'rust@sha256:short']) {
			const root = await project(module);
			await (async () => module.seal(root, { toolchain }))().then(
				async () => {
					const result = await module.check(root);
					same([result.ok, found(result)], [false, ['tool/manifest.json unpinned']], toolchain);
				},
				() => {},
			);
			await rm(root, { recursive: true });
		}
	});
	failure('compiled files without a manifest, and a manifest that is no manifest', async (module) => {
		const root = await project(module);
		await put(root, 'tool/manifest.json', '{ half');
		same(
			await (async () => module.check(root))().then(
				({ ok }) => ok,
				() => false,
			),
			false,
			'broken manifest',
		);
		await unlink(join(root, 'tool/manifest.json'));
		const result = await module.check(root);
		expect(!result.ok && result.proofs['tool/bin/tool.wasm'] === undefined, 'nothing vouches for the file');
		await rm(root, { recursive: true });
	});
	failure('a folder that is not there is not fine', async (module) => {
		same(
			await (async () => module.check(join(tmpdir(), 'no-such-project')))().then(
				({ ok }) => ok,
				() => false,
			),
			false,
			'ok',
		);
	});
});

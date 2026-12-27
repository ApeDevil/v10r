/**
 * Workspace storage probe: a folder of ordinary files against one SQLite file, both written through a real
 * folder handle on disk. Open, read, edit, save, search and rebuild times on the page and in a worker, memory,
 * a browser killed while saving, and a damaged block.
 *
 *   node --experimental-strip-types scripts/perf/workspace-storage-probe.ts [--rounds 9] [--kills 12] [--kinds small,many,sheet,table] [--only names,times,memory,change,kill,damage] [--write]
 *
 * Needs Xvfb, openbox and xdotool, which answer the browser's own write prompt, and the npm registry for the pinned
 * SQLite build, which is never installed in the repository. Folders are made under the system's temporary folder
 * and removed. `--write` replaces workspace-storage/results.json, part by part.
 */
import { execFileSync, spawn } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { cpus, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { type BrowserContext, chromium, type Page } from 'playwright';
import { build } from 'vite';
import {
	documentRows,
	EDITED_ROW,
	editedPath,
	fixtureDocuments,
	joinRows,
	SHEET_PATH,
	type WorkspaceKind,
} from './workspace-storage/fixtures.ts';
import type { StepTimes, StorePlace, WorkspaceLab } from './workspace-storage/page.ts';
import { SQLITE_FILE, SQLITE_SCHEMA } from './workspace-storage/sqlite-file.ts';
import type { StoreName, StoreStep } from './workspace-storage/store-job.ts';

declare const lab: WorkspaceLab;

const args = process.argv.slice(2);
const option = (name: string) => {
	const at = args.indexOf(`--${name}`);
	return at >= 0 ? args[at + 1] : undefined;
};
const ROUNDS = Number(option('rounds') ?? 9);
const KILLS = Number(option('kills') ?? 12);
const PARTS = ['names', 'times', 'memory', 'change', 'kill', 'damage'];
const ONLY = option('only')?.split(',') ?? PARTS;
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const SQLITE_PACKAGE = '@sqlite.org/sqlite-wasm@3.55.0-build1';
const ROOT = resolve(import.meta.dirname, '../..');
const RESULTS = join(ROOT, 'scripts/perf/workspace-storage/results.json');
const WORK = mkdtempSync(join(tmpdir(), 'workspace-storage-'));
const FOLDER = join(WORK, 'workspaces');
const KINDS = (option('kinds')?.split(',') ?? ['small', 'many', 'sheet', 'table']) as WorkspaceKind[];
const STORES: StoreName[] = ['files', 'sqlite'];
const PLACES: StorePlace[] = ['page', 'worker'];

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const spread = (values: number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	const at = (share: number) =>
		Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))].toFixed(2));
	return { median: at(0.5), min: at(0), max: at(0.999), samples: sorted.length };
};
const nameOf = (store: StoreName, kind: WorkspaceKind) => `${store}-${kind}`;

function layOutFiles(folder: string, kind: WorkspaceKind) {
	mkdirSync(join(folder, 'documents'), { recursive: true });
	mkdirSync(join(folder, '.workspace'));
	const listing: Record<string, object> = {};
	const texts: [string, string][] = [];
	for (const { path, text } of fixtureDocuments(kind)) {
		writeFileSync(join(folder, path), text);
		texts.push([path, text]);
		const { size, mtimeMs } = statSync(join(folder, path));
		listing[path] = {
			size,
			lastModified: Math.floor(mtimeMs),
			title: text.slice(0, 120).split('\n', 1)[0].replace('# ', ''),
		};
	}
	writeFileSync(join(folder, '.workspace/listing.json'), JSON.stringify(listing));
	writeFileSync(join(folder, '.workspace/text.json'), JSON.stringify(texts));
}

function layOutSqlite(folder: string, kind: WorkspaceKind) {
	mkdirSync(folder, { recursive: true });
	const database = new DatabaseSync(join(folder, SQLITE_FILE));
	database.exec(SQLITE_SCHEMA);
	database.exec('BEGIN');
	const document = database.prepare('INSERT INTO document (id, path, title) VALUES (?, ?, ?)');
	const row = database.prepare('INSERT INTO document_row VALUES (?, ?, ?)');
	const words = database.prepare('INSERT INTO document_text (rowid, text) VALUES (?, ?)');
	let id = 0;
	for (const { path, text } of fixtureDocuments(kind)) {
		id++;
		document.run(id, path, text.slice(0, 120).split('\n', 1)[0].replace('# ', ''));
		for (const [position, line] of documentRows(path, text).entries()) row.run(id, position, line);
		words.run(id, text);
	}
	database.exec('COMMIT');
	database.close();
}

function layOut(store: StoreName, kind: WorkspaceKind, name = nameOf(store, kind)) {
	const folder = join(FOLDER, name);
	rmSync(folder, { recursive: true, force: true });
	(store === 'files' ? layOutFiles : layOutSqlite)(folder, kind);
	return folder;
}

const documentsIn = (folder: string) =>
	readdirSync(join(folder, 'documents')).filter((name) => !name.endsWith('.crswap'));

function sqliteText(folder: string, path: string): string {
	const database = new DatabaseSync(join(folder, SQLITE_FILE), { readOnly: true });
	const rows = database
		.prepare(
			'SELECT text FROM document_row WHERE document_id = (SELECT id FROM document WHERE path = ?) ORDER BY position',
		)
		.all(path) as { text: string }[];
	database.close();
	return joinRows(
		path,
		rows.map(({ text }) => text),
	);
}

async function builtPage() {
	const outDir = join(WORK, 'page');
	await build({
		configFile: false,
		root: ROOT,
		logLevel: 'warn',
		publicDir: false,
		base: './',
		worker: { format: 'es' },
		build: {
			outDir,
			emptyOutDir: true,
			modulePreload: false,
			rollupOptions: {
				input: join(ROOT, 'scripts/perf/workspace-storage/page.ts'),
				output: { entryFileNames: 'page.js' },
			},
		},
	});
	writeFileSync(
		join(outDir, 'index.html'),
		'<!doctype html><html lang="en"><title>Workspace</title><body style="height:90vh"><script type="module" src="page.js"></script>',
	);
	const packages = join(WORK, 'packages');
	execFileSync(
		'npm',
		['install', '--prefix', packages, '--ignore-scripts', '--no-audit', '--no-fund', SQLITE_PACKAGE],
		{ stdio: 'ignore' },
	);
	cpSync(join(packages, 'node_modules/@sqlite.org/sqlite-wasm/dist'), join(outDir, 'sqlite'), { recursive: true });
	return outDir;
}

const TYPES: Record<string, string> = {
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.mjs': 'text/javascript',
	'.wasm': 'application/wasm',
};

async function served(dir: string) {
	const server = createServer((request, response) => {
		const path = new URL(request.url ?? '/', 'http://localhost').pathname;
		const file = join(dir, path === '/' ? 'index.html' : path.slice(1));
		if (!existsSync(file)) return response.writeHead(404).end();
		response.writeHead(200, {
			'content-type': TYPES[extname(file)] ?? 'text/plain',
			'cross-origin-opener-policy': 'same-origin',
			'cross-origin-embedder-policy': 'require-corp',
		});
		response.end(readFileSync(file));
	});
	await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
	return { server, origin: `http://localhost:${(server.address() as AddressInfo).port}` };
}

async function virtualScreen(number: number) {
	const env = { ...process.env, DISPLAY: `:${number}` };
	const screen = spawn('Xvfb', [`:${number}`, '-screen', '0', '1280x800x24'], { stdio: 'ignore' });
	await pause(600);
	const windows = spawn('openbox', [], { env, stdio: 'ignore' });
	await pause(300);
	const stop = () => {
		windows.kill();
		screen.kill();
	};
	return { env, stop };
}
type Screen = Awaited<ReturnType<typeof virtualScreen>>;

/** Drops the folder on the page, as a person would, and answers the write prompt with the keyboard. */
async function grantedBrowser(origin: string, screen: Screen) {
	const server = await chromium.launchServer({ executablePath: CHROMIUM, headless: false, env: screen.env });
	const browser = await chromium.connect(server.wsEndpoint());
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(origin);
	const devtools = await context.newCDPSession(page);
	const data = { items: [], files: [FOLDER], dragOperationsMask: 19 };
	for (const type of ['dragEnter', 'dragOver', 'drop'] as const)
		await devtools.send('Input.dispatchDragEvent', { type, x: 100, y: 100, data });
	await page.waitForFunction(() => lab.keepDropped());
	await page.mouse.click(50, 50);
	let state = '';
	const asked = page
		.evaluate(() => lab.askToWrite())
		.then((answer) => {
			state = answer;
		});
	for (let attempt = 0; attempt < 8 && !state; attempt++) {
		await pause(700);
		if (!state) execFileSync('xdotool', ['key', 'Tab', 'sleep', '0.1', 'key', 'Return'], { env: screen.env });
	}
	await Promise.race([asked, pause(2_000)]);
	if (state !== 'granted') throw new Error(`the folder is not writable: ${state || 'no answer'}`);
	return { context, page, version: browser.version(), process: server.process(), close: () => server.close() };
}

const freshPage = async (context: BrowserContext, origin: string) => {
	const page = await context.newPage();
	await page.goto(origin);
	return page;
};

const step = (page: Page, place: StorePlace, store: StoreName, kind: WorkspaceKind, name: StoreStep, edit = 0) =>
	page.evaluate(([place, workspace, job]) => lab.step(place, workspace, job), [
		place,
		nameOf(store, kind),
		{ store, step: name, path: editedPath(kind), edit },
	] as const);

async function timed(context: BrowserContext, origin: string) {
	const cells: object[] = [];
	for (const kind of KINDS)
		for (const store of STORES)
			for (const place of PLACES) {
				const folder = layOut(store, kind);
				const taken = new Map<StoreStep, StepTimes[]>();
				const take = async (page: Page, name: StoreStep, edit = 0) => {
					const times = await step(page, place, store, kind, name, edit);
					taken.set(name, [...(taken.get(name) ?? []), times]);
				};
				for (let round = 0; round < Math.min(5, ROUNDS); round++) {
					const page = await freshPage(context, origin);
					await take(page, 'open');
					await take(page, 'first search');
					await page.close();
				}
				const page = await freshPage(context, origin);
				await step(page, place, store, kind, 'open');
				for (let round = 1; round <= ROUNDS; round++) {
					await take(page, 'read');
					await take(page, 'edit', round);
					await take(page, 'save', round);
				}
				const slow = kind === 'many' ? 3 : 5;
				for (let round = 0; round < slow; round++) {
					await take(page, 'search');
					if (store === 'files') {
						await take(page, 'scan');
						await take(page, 'reconcile');
						await take(page, 'listing');
					}
					await take(page, 'rebuild');
				}
				await page.close();
				const path = editedPath(kind);
				const text = store === 'files' ? readFileSync(join(folder, path), 'utf8') : sqliteText(folder, path);
				cells.push({
					kind,
					store,
					place,
					savedText: { path, length: text.length, hash: await sha256(text) },
					steps: Object.fromEntries(
						[...taken].map(([name, times]) => [
							name,
							{
								ms: spread(times.map(({ ms }) => ms)),
								blockedMs: spread(times.map(({ blockedMs }) => blockedMs)),
								value: times.at(-1)?.value,
							},
						]),
					),
				});
				console.log(
					kind,
					store,
					place,
					[...taken]
						.map(
							([name, times]) =>
								`${name} ${spread(times.map(({ ms }) => ms)).median}/${spread(times.map(({ blockedMs }) => blockedMs)).median}`,
						)
						.join('  '),
				);
			}
	return cells;
}

const sha256 = async (text: string) =>
	Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
		.toString('hex')
		.slice(0, 16);

async function remembered(context: BrowserContext, origin: string) {
	const cells: object[] = [];
	for (const kind of KINDS)
		for (const store of STORES) {
			layOut(store, kind);
			const page = await freshPage(context, origin);
			const devtools = await context.newCDPSession(page);
			const heap = async () => {
				await devtools.send('HeapProfiler.collectGarbage');
				const usage = (await devtools.send('Runtime.getHeapUsage')) as {
					usedSize: number;
					backingStorageSize?: number;
				};
				return usage.usedSize + (usage.backingStorageSize ?? 0);
			};
			const empty = await heap();
			const opened = await step(page, 'page', store, kind, 'open');
			const afterOpen = await heap();
			await step(page, 'page', store, kind, 'read');
			await step(page, 'page', store, kind, 'edit', 1);
			const saved = await step(page, 'page', store, kind, 'save', 1);
			const afterSave = await heap();
			const searched = await step(page, 'page', store, kind, 'search');
			const afterSearch = await heap();
			const kb = (bytes: number) => Math.round(bytes / 1024);
			const cell = {
				kind,
				store,
				openKb: kb(afterOpen - empty),
				openWasmKb: kb(opened.wasmBytes),
				savedKb: kb(afterSave - empty),
				savedWasmKb: kb(saved.wasmBytes),
				searchedKb: kb(afterSearch - empty),
				searchedWasmKb: kb(searched.wasmBytes),
			};
			console.log(JSON.stringify(cell));
			cells.push(cell);
			await page.close();
		}
	return cells;
}

async function changedInside(context: BrowserContext, origin: string) {
	mkdirSync(join(FOLDER, 'change'), { recursive: true });
	const page = await freshPage(context, origin);
	const cells: object[] = [];
	for (const megabytes of [0.004, 1, 10, 50, 200]) {
		const times = await page.evaluate(([bytes, rounds]) => lab.changeInside('change', bytes, rounds), [
			Math.round(megabytes * 2 ** 20),
			ROUNDS,
		] as const);
		cells.push({ megabytes, ms: spread(times) });
		console.log('4 KB inside', megabytes, 'MB', spread(times));
	}
	await page.close();
	return cells;
}

async function openedInPlace(context: BrowserContext, origin: string) {
	const page = await freshPage(context, origin);
	const answers = {
		pickedFolder: await page.evaluate(() => lab.openInPlace('change', true)),
		privateFileSystem: await page.evaluate(() => lab.openInPlace('change', false)),
	};
	console.log(answers);
	await page.close();
	return answers;
}

async function writtenAs(context: BrowserContext, origin: string) {
	mkdirSync(join(FOLDER, 'names'), { recursive: true });
	const page = await freshPage(context, origin);
	const cells: object[] = [];
	for (const name of [
		'a.txt',
		'a.md',
		'a.csv',
		'a.json',
		'a.jsonl',
		'a.html',
		'a.svg',
		'a.sqlite',
		'a.db',
		'a.bin',
		'a.zip',
		'a.gz',
		'a.xlsx',
		'a.v10r',
		'00000001',
		'00000001.md',
	]) {
		const ms = spread(
			await page.evaluate(([name, rounds]) => lab.writeAs('names', name, rounds), [name, ROUNDS] as const),
		);
		cells.push({ name, ms });
		console.log(name, ms);
	}
	await page.close();
	return cells;
}

async function killedWhileSaving(origin: string, screens: Screen[]) {
	const cells: object[] = [];
	for (const store of STORES) {
		const outcomes: {
			acknowledged: number;
			onDisk: number;
			whole: boolean;
			leftovers: number;
			staleListing: boolean | null;
		}[] = [];
		const queue = Array.from({ length: KILLS }, (_, attempt) => attempt);
		await Promise.all(
			screens.map(async (screen) => {
				for (let attempt = queue.shift(); attempt !== undefined; attempt = queue.shift()) {
					const name = `kill-${store}-${attempt}`;
					const folder = layOut(store, 'sheet', name);
					const { page, process: browser } = await grantedBrowser(origin, screen);
					let acknowledged = 0;
					await page.exposeFunction('savedEdit', (edit: number) => {
						acknowledged = edit;
					});
					page
						.evaluate(
							([workspace, job]) =>
								lab.saveWithoutEnd(
									workspace,
									job,
									(globalThis as unknown as { savedEdit(edit: number): void }).savedEdit,
								),
							[name, { store, path: SHEET_PATH }] as const,
						)
						.catch(() => {});
					while (acknowledged < 3) await pause(5);
					await pause((attempt * 37) % 211);
					process.kill(-(browser.pid as number), 'SIGKILL');
					await pause(200);
					outcomes.push({ acknowledged, ...afterKill(store, folder) });
					rmSync(folder, { recursive: true, force: true });
				}
			}),
		);
		const cell = {
			store,
			kills: outcomes.length,
			whole: outcomes.filter(({ whole }) => whole).length,
			acknowledgedLost: outcomes.filter(({ acknowledged, onDisk }) => onDisk < acknowledged).length,
			leftHiddenCopy: outcomes.filter(({ leftovers }) => leftovers > 0).length,
			staleListing: outcomes.filter(({ staleListing }) => staleListing).length,
			outcomes,
		};
		console.log({
			...cell,
			outcomes: outcomes.map(({ acknowledged, onDisk }) => `${acknowledged}>${onDisk}`).join(' '),
		});
		cells.push(cell);
	}
	return cells;
}

function afterKill(store: StoreName, folder: string) {
	const leftovers = readdirSync(folder, { recursive: true }).filter((name) => String(name).endsWith('.crswap')).length;
	const valueIn = (text: string) => JSON.parse(text).cells[`B${EDITED_ROW + 1}`].v as number;
	try {
		if (store === 'files') {
			const listing = JSON.parse(readFileSync(join(folder, '.workspace/listing.json'), 'utf8'));
			const { size, mtimeMs } = statSync(join(folder, SHEET_PATH));
			const known = listing[SHEET_PATH];
			return {
				onDisk: valueIn(readFileSync(join(folder, SHEET_PATH), 'utf8')),
				whole: documentsIn(folder).length === 101,
				leftovers,
				staleListing: known.size !== size || known.lastModified !== Math.floor(mtimeMs),
			};
		}
		const database = new DatabaseSync(join(folder, SQLITE_FILE), { readOnly: true });
		const check = database.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
		database.close();
		return {
			onDisk: valueIn(sqliteText(folder, SHEET_PATH)),
			whole: check.integrity_check === 'ok',
			leftovers,
			staleListing: null,
		};
	} catch {
		return { onDisk: -1, whole: false, leftovers, staleListing: null };
	}
}

/** One 4 KB block in the middle turns to zeros: how many of the 5,000 documents still read as they were? */
function damaged() {
	const originals = new Map([...fixtureDocuments('many')].map(({ path, text }) => [path, text]));
	const zero = (file: string, at: number) => {
		const bytes = readFileSync(file);
		bytes.fill(0, at, at + 4096);
		writeFileSync(file, bytes);
	};
	const files = layOut('files', 'many', 'damage-files');
	zero(join(files, 'documents/note-02500.md'), 0);
	const lostFiles = [...originals].filter(([path, text]) => readFileSync(join(files, path), 'utf8') !== text).length;
	const pages = [0, 0.1, 0.3, 0.5, 0.7, 0.9].map((share) => {
		const folder = layOut('sqlite', 'many', 'damage-sqlite');
		const file = join(folder, SQLITE_FILE);
		zero(file, Math.floor((statSync(file).size * share) / 4096) * 4096);
		let lost = 0;
		try {
			const database = new DatabaseSync(file, { readOnly: true });
			const read = database.prepare(
				'SELECT text FROM document_row WHERE document_id = (SELECT id FROM document WHERE path = ?) ORDER BY position',
			);
			for (const [path, text] of originals)
				try {
					if (
						joinRows(
							path,
							(read.all(path) as { text: string }[]).map((row) => row.text),
						) !== text
					)
						lost++;
				} catch {
					lost++;
				}
			database.close();
		} catch {
			lost = originals.size;
		}
		return { share, lost };
	});
	const result = { documents: originals.size, files: lostFiles, sqlite: pages };
	console.log(JSON.stringify(result));
	return result;
}

/** A run over some kinds of workspace leaves the results of the others alone. */
const keepOthers = (before: unknown, now: object[]) => [
	...((before ?? []) as { kind: WorkspaceKind }[]).filter(({ kind }) => !KINDS.includes(kind)),
	...now,
];

const results: Record<string, unknown> = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
const screens: Screen[] = [];
let stopServer = () => {};
try {
	mkdirSync(FOLDER);
	if (ONLY.includes('damage')) results.damage = damaged();
	if (ONLY.some((part) => part !== 'damage')) {
		const { server, origin } = await served(await builtPage());
		stopServer = () => server.close();
		screens.push(await virtualScreen(70));
		if (ONLY.some((part) => ['names', 'times', 'memory', 'change'].includes(part))) {
			const { context, version, close } = await grantedBrowser(origin, screens[0]);
			results.environment = {
				browser: version,
				processors: cpus().length,
				model: cpus()[0].model,
				sqlite: SQLITE_PACKAGE,
				rounds: ROUNDS,
			};
			if (ONLY.includes('names')) results.names = await writtenAs(context, origin);
			if (ONLY.includes('times')) results.times = keepOthers(results.times, await timed(context, origin));
			if (ONLY.includes('memory')) results.memory = keepOthers(results.memory, await remembered(context, origin));
			if (ONLY.includes('change')) {
				results.change = await changedInside(context, origin);
				results.inPlace = await openedInPlace(context, origin);
			}
			await close();
		}
		if (ONLY.includes('kill')) {
			for (const number of [71, 72, 73]) screens.push(await virtualScreen(number));
			results.kill = await killedWhileSaving(origin, screens);
		}
	}
	if (args.includes('--write')) writeFileSync(RESULTS, `${JSON.stringify(results, null, '\t')}\n`);
} finally {
	for (const screen of screens) screen.stop();
	stopServer();
	rmSync(WORK, { recursive: true, force: true });
}

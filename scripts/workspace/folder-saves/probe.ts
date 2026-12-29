/**
 * Saves into a real folder on disk through Chromium: two tabs at once, another program writing at the same moment,
 * a browser killed while it saves, a full disk, files damaged between two visits, and the same operations against the
 * stand-in service behind a pretended journey.
 *
 *   node --experimental-strip-types scripts/workspace/folder-saves/probe.ts [--only tabs,program,disk,damage,service,kills] [--rounds 20] [--kills 8]
 *
 * About a minute. Needs Xvfb, openbox and xdotool; the full disk needs the right to mount a small tmpfs.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Page } from 'playwright';
import { build } from 'vite';
import type { FolderSavesLab } from './page.ts';

declare const lab: FolderSavesLab;

const { values } = parseArgs({
	options: {
		only: { type: 'string', default: 'tabs,program,disk,damage,service,kills' },
		rounds: { type: 'string', default: '20' },
		kills: { type: 'string', default: '8' },
	},
});
const only = values.only.split(',');
const ROUNDS = Number(values.rounds);
const KILLS = Number(values.kills);
const CHROMIUM = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/opt/pw-browsers/chromium';
const ROOT = resolve(import.meta.dirname, '../../..');
const WORK = mkdtempSync(join(tmpdir(), 'folder-saves-'));
const FOLDER = join(WORK, 'chosen');
const SCREEN = { ...process.env, DISPLAY: `:${100 + (process.pid % 400)}` };
const LONG = 200_000;
/** Invented, so the time of a call can be told from the time of the work. */
const JOURNEY_MS = 50;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const documentIn = (name: string) => join(FOLDER, name, 'projects/Plans/plan.md');
const report = (name: string, seen: object) => console.info(name, JSON.stringify(seen));

async function servedPage() {
	const outDir = join(WORK, 'page');
	await build({
		configFile: false,
		root: ROOT,
		logLevel: 'warn',
		publicDir: false,
		build: {
			outDir,
			emptyOutDir: true,
			modulePreload: false,
			rollupOptions: { input: join(import.meta.dirname, 'page.ts'), output: { entryFileNames: 'page.js' } },
		},
	});
	const html =
		'<!doctype html><title>Saves</title><body style="height:90vh"><script type="module" src="page.js"></script>';
	const server = createServer((request, response) => {
		const script = request.url === '/page.js';
		response.setHeader('content-type', script ? 'text/javascript' : 'text/html');
		response.end(script ? readFileSync(join(outDir, 'page.js')) : html);
	});
	await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
	return { server, origin: `http://localhost:${(server.address() as AddressInfo).port}` };
}

/** A browser without a history that gets the folder by dropping it and answers the write prompt with the keyboard. */
async function grantedBrowser(origin: string) {
	const server = await chromium.launchServer({ executablePath: CHROMIUM, headless: false, env: SCREEN });
	const browser = await chromium.connect(server.wsEndpoint());
	const context = await browser.newContext();
	const open = async () => {
		const page = await context.newPage();
		await page.goto(origin);
		return page;
	};
	const page = await open();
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
		if (!state) execFileSync('xdotool', ['key', 'Tab', 'sleep', '0.1', 'key', 'Return'], { env: SCREEN });
	}
	await Promise.race([asked, pause(2000)]);
	assert.equal(state, 'granted');
	return { page, open, version: browser.version(), kill: () => server.kill(), close: () => server.close() };
}

const workspace = async (page: Page, name: string, content = 'start') => {
	mkdirSync(join(FOLDER, name), { recursive: true });
	assert.equal((await page.evaluate(([name, content]) => lab.begin(name, content), [name, content])).status, 'done');
};
const look = async (page: Page, name: string) => {
	const { document, check, texts, project } = await page.evaluate((name) => lab.look(name), name);
	return {
		content: document.status === 'done' ? document.value.content : null,
		refusal: document.status === 'refused' ? document.reason : null,
		check: check.status === 'done' ? check.value : null,
		texts,
		missing: project.status === 'done' ? project.value.missing.length : null,
	};
};
const save = (page: Page, name: string, text: string, times: number, startAt = 0, turns = true) =>
	page.evaluate(([name, text, times, startAt, turns]) => lab.save(name, text, times, startAt, turns), [
		name,
		text,
		times,
		startAt,
		turns,
	] as const);

async function twoTabs(tabs: Page[]) {
	await workspace(tabs[0], 'tabs');
	const refusals: Record<string, number> = {};
	const wins = { withTurns: [0, 0, 0], withoutTurns: [0, 0, 0] };
	for (const turns of [true, false])
		for (let round = 0; round < ROUNDS; round++) {
			const at = Date.now() + 80;
			const answers = await Promise.all(
				tabs.map((tab, side) => save(tab, 'tabs', `${turns}${round}${side}\n`, 1000, at, turns)),
			);
			const done = answers.flatMap(({ status }, side) => (status === 'done' ? [side] : []));
			wins[turns ? 'withTurns' : 'withoutTurns'][done.length]++;
			for (const answer of answers)
				if (!turns && answer.status === 'refused') refusals[answer.reason] = (refusals[answer.reason] ?? 0) + 1;
			if (!turns) continue;
			assert.deepEqual(answers.map((answer) => (answer.status === 'refused' ? answer.reason : 'done')).sort(), [
				'conflict',
				'done',
			]);
			assert.equal(readFileSync(documentIn('tabs'), 'utf8').split('\n')[0], `true${round}${done[0]}`);
		}
	report('two tabs, rounds by number of saves that won [0, 1, 2]:', { ...wins, refusalsWithoutTurns: refusals });
	assert.equal(wins.withTurns[1], ROUNDS);
}

async function anotherProgram(page: Page) {
	await workspace(page, 'program');
	const began = Date.now();
	await save(page, 'program', 'measured\n', LONG);
	const span = (Date.now() - began) * 1.3;
	const seen = { saveMs: Date.now() - began, refusedAsConflict: 0, keptInHistory: 0, theirsCameLast: 0, lost: 0 };
	for (let round = 0; round < ROUNDS; round++) {
		const at = Date.now() + 60;
		const saving = save(page, 'program', `ours ${round}\n`, LONG, at);
		await pause(at - Date.now() + (round * span) / ROUNDS);
		const theirs = `theirs ${round}`;
		writeFileSync(documentIn('program'), theirs);
		const answer = await saving;
		const { content, texts } = await look(page, 'program');
		if (answer.status === 'refused') {
			assert.equal(content, theirs);
			seen.refusedAsConflict++;
		} else if (content === theirs) seen.theirsCameLast++;
		else if (texts.includes(theirs)) seen.keptInHistory++;
		else seen.lost++;
	}
	report('another program writes during a save:', seen);
}

async function killedWhileSaving(origin: string) {
	const states: Record<string, number> = {};
	let from = 1;
	for (let kill = 0; kill < KILLS; kill++) {
		const browser = await grantedBrowser(origin);
		if (kill === 0) await workspace(browser.page, 'killed', '0\n'.repeat(LONG));
		let saved = from - 1;
		browser.page.on('console', (message) => {
			saved = Number(message.text().replace('saved ', ''));
		});
		void browser.page.evaluate(([from, times]) => lab.saveForever('killed', times, from), [from, LONG]).catch(() => {});
		await pause(400 + Math.random() * 300);
		await browser.kill();
		await pause(200);
		const text = readFileSync(documentIn('killed'), 'utf8');
		const version = Number(text.split('\n')[0]);
		assert.equal(text, `${version}\n`.repeat(LONG));
		assert.ok(version >= saved, `version ${saved} was called saved, ${version} is there`);
		const next = await grantedBrowser(origin);
		const { check, missing } = await look(next.page, 'killed');
		assert.equal(missing, 0);
		const lastSave = Number(check?.lastSave?.split('\n')[0]);
		assert.equal(lastSave, check?.state === 'save-unfinished' ? version + 1 : version);
		states[check?.state ?? 'none'] = (states[check?.state ?? 'none'] ?? 0) + 1;
		await next.close();
		from = version + 1;
	}
	const left = readdirSync(join(FOLDER, 'killed/projects/Plans')).filter((name) => name.endsWith('.crswap'));
	report('browser killed while saving, state found afterwards:', { ...states, unfinishedCopiesLeft: left.length });
}

/** Mounted before the browser starts, which would otherwise keep seeing the folder below. */
function smallDisk(): string | null {
	const place = join(FOLDER, 'full');
	mkdirSync(place, { recursive: true });
	return spawnSync('mount', ['-t', 'tmpfs', '-o', 'size=3m', 'tmpfs', place]).status === 0 ? place : null;
}

async function fullDisk(page: Page, place: string | null) {
	if (!place) return report('full disk:', { notRun: 'a small disk cannot be mounted here' });
	await workspace(page, 'full');
	assert.equal((await save(page, 'full', 'kept\n', 1)).status, 'done');
	for (const [at, fill] of [
		['the note of the save', 2_900_000],
		['the document', 2_300_000],
	] as const) {
		writeFileSync(join(place, 'filler'), Buffer.alloc(fill));
		const answer = await save(page, 'full', 'too long\n', 60_000);
		const { content, check } = await look(page, 'full');
		assert.equal(content, 'kept\n');
		report(`full disk at ${at}:`, { ...answer, state: check?.state });
		rmSync(join(place, 'filler'));
	}
	assert.equal((await save(page, 'full', 'fits\n', 1)).status, 'done');
}

async function damagedBetweenVisits(page: Page) {
	await workspace(page, 'damaged');
	await save(page, 'damaged', 'last good\n', 1);
	writeFileSync(documentIn('damaged'), Buffer.from([0xff, 0xfe, 0]));
	const found = await look(page, 'damaged');
	assert.deepEqual([found.refusal, found.check], ['damaged', { state: 'damaged', lastSave: 'last good\n' }]);
	assert.equal((await page.evaluate(() => lab.restore('damaged', 'last good\n'))).status, 'done');
	assert.equal(readFileSync(documentIn('damaged'), 'utf8'), 'last good\n');
	const list = join(FOLDER, 'damaged/projects/Plans/project.json');
	const before = readFileSync(list, 'utf8');
	writeFileSync(list, before.slice(0, 40));
	assert.equal((await page.evaluate(() => lab.restoreProject('damaged'))).status, 'done');
	assert.equal(readFileSync(list, 'utf8'), before);
	report('damaged document and project list:', { restored: true });
}

async function besideService(page: Page) {
	mkdirSync(join(FOLDER, 'timed'));
	const rounds = Math.min(ROUNDS, 15);
	const inFolder = await page.evaluate((rounds) => lab.timeFolder('timed', rounds), rounds);
	const inService = await page.evaluate(([ms, rounds]) => lab.timeService(ms, rounds), [JOURNEY_MS, rounds] as const);
	const middle = (all: { ms: number }[]) => Math.round(all.map(({ ms }) => ms).sort((a, b) => a - b)[all.length >> 1]);
	for (const [name, times] of Object.entries(inFolder)) {
		const [{ calls, bytes }] = inService[name];
		report(`${name}:`, { folderMs: middle(times), serviceMs: middle(inService[name]), calls, bytes });
	}
}

const screen = spawn('Xvfb', [SCREEN.DISPLAY, '-screen', '0', '1280x800x24'], { stdio: 'ignore' });
await pause(600);
const windows = spawn('openbox', [], { env: SCREEN, stdio: 'ignore' });
mkdirSync(FOLDER);
const disk = only.includes('disk') ? smallDisk() : null;
const { server, origin } = await servedPage();
try {
	if (only.some((part) => part !== 'kills')) {
		const browser = await grantedBrowser(origin);
		report('browser:', { version: browser.version });
		if (only.includes('tabs')) await twoTabs([browser.page, await browser.open()]);
		if (only.includes('program')) await anotherProgram(browser.page);
		if (only.includes('disk')) await fullDisk(browser.page, disk);
		if (only.includes('damage')) await damagedBetweenVisits(browser.page);
		if (only.includes('service')) await besideService(browser.page);
		await browser.close();
	}
	if (only.includes('kills')) await killedWhileSaving(origin);
} finally {
	server.close();
	if (disk) execFileSync('umount', [disk]);
	windows.kill();
	screen.kill();
	if (existsSync(WORK)) rmSync(WORK, { recursive: true, force: true });
}

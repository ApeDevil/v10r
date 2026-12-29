/**
 * The scenario of the Adaptive Workspace program in one go, with a real folder, Chromium's own windows and questions,
 * and the production build: create, edit offline, end the browser during a save, clear the site data, open the folder
 * from another profile, back up and restore, copy to the example service and back. Words made up for the run then
 * must not be anywhere outside the folder: not in a request, not in what the browser keeps on disk.
 *
 *   bun run build
 *   node --experimental-strip-types scripts/workspace/scenario/probe.ts [--write results.json] [--shots <directory>] [--port 4190]
 *
 * About two minutes. Needs Xvfb, openbox, xdotool and ImageMagick, and `.env.placeholder` in the environment.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { expect } from '@playwright/test';
import { type BrowserContext, chromium, type Page } from 'playwright';
import { CONSENT_COOKIE } from '../../../src/lib/analytics/consent-cookie.ts';
import { choose, desk, mode, newDocument, row, status, text } from '../../../tests/browser/local-desk.ts';
import { answerChooser, capture, clickAt, pause, press } from '../folder-access/desktop.ts';
import { filesBelow, privateWords, readNetLog, tracesBelow, wordsIn } from './private-traces.ts';
import { openRecordedSite } from './recorded-site.ts';

const { values } = parseArgs({
	options: {
		port: { type: 'string', default: '4190' },
		write: { type: 'string' },
		shots: { type: 'string' },
		keep: { type: 'boolean' },
		inside: { type: 'boolean' },
	},
});
if (!values.inside) {
	const again = [
		'node',
		'--experimental-strip-types',
		'--no-warnings',
		import.meta.filename,
		'--inside',
		...process.argv.slice(2),
	];
	const session = [
		'sh',
		'-c',
		'openbox >/dev/null 2>&1 & sleep 1; "$@"; code=$?; kill %1 2>/dev/null; exit $code',
		'sh',
		...again,
	];
	const { status } = spawnSync('xvfb-run', ['-a', '-s', '-screen 0 1440x960x24', ...session], { stdio: 'inherit' });
	process.exit(status ?? 1);
}

const EXECUTABLE = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? '/opt/pw-browsers/chromium';
const QUESTION_MS = 1800;
const ALLOW_THIS_TIME = [285, 268] as const;
const LONG_TEXT = { lines: 400, wordsPerLine: 40 };
/** Chromium stores what stands in the fields of a page for "Restore pages", a few seconds after it changed. */
const BROWSER_NOTES_MS = 7000;
const DESK = '/showcases/desk';

const words = privateWords();
const home = mkdtempSync(join(tmpdir(), 'workspace-scenario-'));
const documents = join(home, 'Documents');
const original = join(documents, 'plans');
const restored = join(documents, 'restored');
const returned = join(documents, 'returned');
for (const folder of [original, restored, returned, join(home, '.config'), join(home, 'logs')])
	mkdirSync(folder, { recursive: true });
writeFileSync(join(home, '.config/user-dirs.dirs'), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
// The folder window completes a typed path when there is only one folder to go on to, so there have to be two.
for (const beside of ['letters', 'scans']) mkdirSync(join(original, beside));
writeFileSync(join(original, 'taxes.txt'), 'not part of any workspace');
const workspace = join(original, 'Velociraptor');
const PROJECT = `projects/${words.project}`;
const NOTE = `${words.document}.md`;
const TABLE = `${words.table}.csv`;
const TABLE_TEXT = `\uFEFFitem;price\r\n${words.table};1,50\r\n`;

const shots = values.shots && resolve(values.shots);
if (shots) mkdirSync(shots, { recursive: true });
const shoot = (name: string) => shots && capture(join(shots, `${name}.png`));

const site = await openRecordedSite(Number(values.port));
const findings: Record<string, unknown> = {};
const pageErrors: string[] = [];
const netLogs: string[] = [];
let context: BrowserContext;
let page: Page;
let controlFrom = 0;
let running = '';

function watch(opened: Page) {
	opened.setDefaultTimeout(15_000);
	opened.on('pageerror', (error) => pageErrors.push(`${running}: ${error.message}`));
	return opened;
}

async function startBrowser(profile: string) {
	const netLog = join(home, 'logs', `${profile}-${netLogs.length}.json`);
	netLogs.push(netLog);
	context = await chromium.launchPersistentContext(join(home, profile), {
		executablePath: EXECUTABLE,
		headless: false,
		viewport: null,
		acceptDownloads: true,
		ignoreDefaultArgs: ['--enable-automation'],
		args: [
			'--no-sandbox',
			'--window-size=1440,960',
			'--window-position=0,0',
			`--log-net-log=${netLog}`,
			'--net-log-capture-mode=Everything',
		],
		env: { ...(process.env as Record<string, string>), HOME: home, LANG: 'C.UTF-8', CHROMIUM_KEEP_HOME: '1' },
	});
	page = watch(context.pages()[0]);
}

/** Every permission a visitor can give, so nothing is quiet only because it was not allowed. */
const agreeToAnalytics = () => context.addCookies([{ name: CONSENT_COOKIE, value: 'analytics', url: site.origin }]);

/** Looked up beforehand, because a save takes only milliseconds. */
function processesOf(profile: string): number[] {
	const marker = `--user-data-dir=${join(home, profile)}`;
	return readdirSync('/proc')
		.filter((name) => /^\d+$/.test(name))
		.map(Number)
		.filter((id) => {
			try {
				return readFileSync(`/proc/${id}/cmdline`, 'utf8').includes(marker);
			} catch {
				return false;
			}
		});
}

function kill(processes: number[]) {
	for (const id of processes)
		try {
			process.kill(id, 'SIGKILL');
		} catch {
			// It ended with its parent.
		}
}

async function openLocal() {
	await page.goto(site.origin + DESK);
	await expect(async () => {
		await mode(page, 'This device').click({ timeout: 1000 });
		await expect(desk(page)).toBeVisible({ timeout: 1000 });
	}).toPass();
}

const dialog = () => page.getByRole('dialog');
const click = (name: string) => dialog().getByRole('button', { name, exact: true }).click({ noWaitAfter: true });

async function allow(name: string) {
	await pause(QUESTION_MS);
	shoot(name);
	press('Tab', 'Return');
}

async function chooseFolder(folder: string, how: 'inside' | 'dedicated' | 'open', { remember = false } = {}) {
	await click(how === 'open' ? 'Open a workspace' : 'Create a workspace');
	if (how === 'dedicated') await dialog().getByText('In an empty folder made for this').click();
	if (remember) await dialog().getByText('Remember this folder in this browser').click();
	await click('Choose folder');
	await answerChooser(folder);
	await allow(`allow-${how}`);
}

const saveNow = async () => {
	await page.keyboard.press('ControlOrMeta+s');
	await expect(status(page)).toHaveText('Saved in Velociraptor');
};

const cell = (column: number, line: number) =>
	desk(page)
		.getByRole('grid')
		.locator('tbody tr')
		.nth(line)
		.locator('td')
		.nth(column + 1);

async function typeInCell(column: number, line: number, typed: string) {
	await cell(column, line).click();
	await page.keyboard.type(typed);
	await page.keyboard.press('Enter');
}

const read = (path: string, from = workspace) => readFileSync(join(from, PROJECT, path), 'utf8');

/** The documents as any other program sees them, by name and digest. */
const visibleFiles = (folder: string) =>
	Object.fromEntries(
		filesBelow(join(folder, PROJECT))
			.filter((path) => !path.startsWith('.workspace') && path !== 'project.json')
			.map((path) => [
				path,
				createHash('sha256')
					.update(readFileSync(join(folder, PROJECT, path)))
					.digest('hex'),
			]),
	);

async function step(name: string, work: () => Promise<unknown>) {
	running = name;
	const from = site.position();
	const began = Date.now();
	try {
		const seen = await work();
		const sent = site.requests(from);
		findings[name] = {
			...(seen as object),
			seconds: Math.round((Date.now() - began) / 100) / 10,
			requests: sent.length,
			otherThanGet: sent.filter(({ method }) => method !== 'GET').map(({ method, path }) => `${method} ${path}`),
		};
		console.info(`ok    ${name}`, JSON.stringify(findings[name]));
	} catch (error) {
		shoot('stopped');
		console.error(`FAIL  ${name}\n${(error as Error).stack?.slice(0, 2000)}`);
		throw error;
	}
}

async function endDuringSave(profile: string) {
	const project = join(workspace, PROJECT);
	const [{ id }] = JSON.parse(readFileSync(join(project, 'project.json'), 'utf8')).documents.filter(
		({ path }: { path: string }) => path === NOTE,
	);
	const record = join(project, '.workspace/saves', id, 'last.json');
	for (let attempt = 1; attempt <= 6; attempt++) {
		const before = read(NOTE);
		const begins = `${words.interrupted}${attempt} `;
		const typed = `${begins.repeat(LONG_TEXT.wordsPerLine)}\n`.repeat(LONG_TEXT.lines);
		await text(page, NOTE).fill(typed);
		const processes = processesOf(profile);
		const saving = desk(page)
			.getByRole('button', { name: 'Save now' })
			.click({ noWaitAfter: true })
			.catch(() => {});
		const deadline = Date.now() + 20_000;
		while (!(existsSync(record) && readFileSync(record, 'utf8').includes(begins))) {
			if (Date.now() > deadline) throw new Error('The save was never noted');
			await new Promise(setImmediate);
		}
		kill(processes);
		await saving;
		await context.close().catch(() => {});
		await pause(500);
		const after = read(NOTE);
		assert.ok(after === before || after === typed, 'the document is neither the old nor the new text');
		assert.deepEqual(tracesBelow(join(home, profile), words), {});
		if (after === before) return { attempt, typed };
		await startBrowser(profile);
		await openLocal();
		await openAgain();
	}
	throw new Error('Every save finished before the browser ended');
}

async function openAgain() {
	await desk(page).getByRole('button', { name: 'Choose folder' }).click();
	await click('Reconnect');
	await pause(QUESTION_MS);
	shoot('reconnect');
	const connected = page.getByText('Connected to Velociraptor');
	if (!(await connected.isVisible())) clickAt(...ALLOW_THIS_TIME);
	await expect(connected).toBeVisible();
	await click('Done');
	await row(page, NOTE).click();
}

let failed = false;
try {
	await startBrowser('first');
	await agreeToAnalytics();
	await step('create in a folder', async () => {
		await openLocal();
		await desk(page).getByRole('button', { name: 'Choose folder' }).click();
		await chooseFolder(original, 'inside', { remember: true });
		await expect(page.getByText('Connected to Velociraptor')).toBeVisible();
		await click('Done');
		await desk(page).getByRole('textbox', { name: 'Project name' }).fill(words.project);
		await desk(page).getByRole('button', { name: 'Create', exact: true }).click();
		await newDocument(page, words.document, `# ${words.paragraph}\n`);
		await choose(page, words.project, 'New Spreadsheet');
		await typeInCell(0, 0, words.cell);
		await typeInCell(1, 0, '=SUM(1,2)');
		await saveNow();
		writeFileSync(join(workspace, PROJECT, TABLE), TABLE_TEXT);
		assert.equal(read(NOTE), `# ${words.paragraph}\n`);
		assert.equal(JSON.parse(read('Sheet.json')).cells.A1.v, words.cell);
		return { files: Object.keys(visibleFiles(workspace)).length };
	});
	await step('leave a sheet and a form open until the browser has written down the page', async () => {
		await cell(0, 0).click();
		await pause(BROWSER_NOTES_MS);
		const sheet = tracesBelow(join(home, 'first'), words);
		await choose(page, words.project, 'New Record');
		await desk(page).getByRole('button', { name: 'Add', exact: true }).click();
		await page.keyboard.type(words.record);
		await saveNow();
		await pause(BROWSER_NOTES_MS);
		assert.deepEqual([sheet, tracesBelow(join(home, 'first'), words)], [{}, {}]);
	});
	await step('make it available offline', async () => {
		await desk(page).getByRole('button', { name: 'Make available offline' }).click();
		await expect(desk(page).locator('[data-offline="ready"]')).toBeVisible({ timeout: 60_000 });
	});
	await step('edit in a new tab without a connection', async () => {
		site.disappear();
		await context.setOffline(true);
		const online = page;
		page = watch(await context.newPage());
		await online.close();
		await page.goto(site.origin + DESK);
		await expect(page.getByText('You are offline. The Desk on this device works')).toBeVisible();
		await openAgain();
		await expect(text(page, NOTE)).toHaveValue(`# ${words.paragraph}\n`);
		await text(page, NOTE).press('ControlOrMeta+End');
		await page.keyboard.type(words.offline);
		await saveNow();
		await choose(page, TABLE, 'Add to Project');
		await expect(row(page, TABLE)).not.toContainText('not in the project');
		await row(page, TABLE).click();
		await typeInCell(1, 1, '2,75');
		await saveNow();
		await row(page, 'Sheet.json').click();
		await expect(cell(0, 0)).toHaveText(words.cell);
		await expect(cell(1, 0)).toHaveText('3');
		await typeInCell(0, 1, words.offline);
		await saveNow();
		await row(page, NOTE).click();
		assert.equal(read(NOTE), `# ${words.paragraph}\n${words.offline}`);
		assert.equal(read(TABLE), TABLE_TEXT.replace('1,50', '2,75'));
		assert.equal(JSON.parse(read('Sheet.json')).cells.A2.v, words.offline);
	});
	await step('end the browser during a save, and take the text back without a connection', async () => {
		const { attempt, typed } = await endDuringSave('first');
		await startBrowser('first');
		await context.setOffline(true);
		await page.goto(site.origin + DESK);
		await openAgain();
		await expect(desk(page).getByText('The last save did not finish')).toBeVisible();
		await desk(page).getByRole('button', { name: 'Use the text of the last save' }).click();
		await expect(status(page)).toHaveText('Saved in Velociraptor');
		assert.equal(read(NOTE), typed);
		return { endedInAttempt: attempt, bytes: typed.length };
	});

	const afterEditing = visibleFiles(workspace);
	const everyByte = () =>
		Object.fromEntries(
			filesBelow(original).map((path) => [path, readFileSync(join(original, path)).toString('base64')]),
		);
	const folderBefore = everyByte();
	await step('clear the site data', async () => {
		await context.setOffline(false);
		await site.comeBack();
		await context.close();
		assert.deepEqual(tracesBelow(join(home, 'first'), words), {});
		await startBrowser('first');
		await page.goto(site.origin + DESK);
		await openAgain();
		const devtools = await context.newCDPSession(page);
		await devtools.send('Storage.clearDataForOrigin', { origin: site.origin, storageTypes: 'all' });
		await page.close();
		page = watch(await context.newPage());
		await openLocal();
		await desk(page).getByRole('button', { name: 'Choose folder' }).click();
		await expect(dialog().getByRole('button', { name: 'Create a workspace' })).toBeVisible();
		await expect(dialog().getByRole('button', { name: 'Reconnect' })).toHaveCount(0);
		assert.deepEqual(everyByte(), folderBefore);
		await context.close();
	});

	await startBrowser('second');
	await agreeToAnalytics();
	await step('open the folder from a profile that never saw it', async () => {
		await openLocal();
		await desk(page).getByRole('button', { name: 'Choose folder' }).click();
		await chooseFolder(original, 'open');
		await expect(page.getByText('Connected to Velociraptor')).toBeVisible();
		await click('Done');
		await row(page, 'Sheet.json').click();
		await expect(cell(0, 0)).toHaveText(words.cell);
		await expect(cell(0, 1)).toHaveText(words.offline);
		await row(page, TABLE).click();
		await expect(cell(1, 1)).toHaveText('2,75');
		await row(page, NOTE).click();
		await expect(text(page, NOTE)).toHaveValue(read(NOTE));
		assert.deepEqual(everyByte(), folderBefore);
	});
	await step('back up, refuse a damaged copy, restore into an empty folder', async () => {
		await desk(page).getByRole('button', { name: 'Backup files' }).click();
		const started = page.waitForEvent('download');
		await click('Save a backup file');
		const download = await started;
		const name = download.suggestedFilename();
		assert.deepEqual(wordsIn(Buffer.from(name), words), []);
		const backup = join(home, name);
		await download.saveAs(backup);
		await page.keyboard.press('Escape');
		await desk(page).getByRole('button', { name: 'Change folder' }).click();
		await chooseFolder(restored, 'dedicated');
		await expect(page.getByText('Connected to restored')).toBeVisible();
		await click('Done');
		await desk(page).getByRole('button', { name: 'Backup files' }).click();
		const input = dialog().locator('input[type=file]').first();
		const damaged = join(home, 'damaged.zip');
		const bytes = readFileSync(backup);
		bytes[bytes.indexOf(words.cell)] ^= 1;
		writeFileSync(damaged, bytes);
		await input.setInputFiles(damaged);
		await expect(dialog()).toContainText('incomplete or was changed');
		assert.deepEqual(filesBelow(restored), ['workspace.json']);
		await input.setInputFiles(backup);
		await click('Add to this workspace');
		await expect(dialog()).toContainText('Added');
		await page.keyboard.press('Escape');
		assert.deepEqual(visibleFiles(restored), afterEditing);
		return { backupBytes: readFileSync(backup).length };
	});
	const controls = page.getByTestId('workspace-controls');
	const press1 = (name: string) => controls.getByRole('button', { name }).click();
	await step('copy to the example service and from there into a third folder', async () => {
		await page.getByRole('button', { name: 'Workspace and resources' }).click();
		await press1('Copy a project to another place');
		await controls.getByRole('radio', { name: 'To the example service' }).click();
		await press1('See what will be copied');
		await press1('Copy now');
		await expect(controls).toContainText('Copied and compared.');
		await press1('Done');
		const used = await controls.locator('[data-resource="storage-bytes"]').innerText();
		await page.keyboard.press('Escape');
		await desk(page).getByRole('button', { name: 'Change folder' }).click();
		await chooseFolder(returned, 'dedicated');
		await expect(page.getByText('Connected to returned')).toBeVisible();
		await click('Done');
		await page.getByRole('button', { name: 'Workspace and resources' }).click();
		await press1('Copy a project to another place');
		await controls.getByRole('radio', { name: 'From the example service' }).click();
		await press1('See what will be copied');
		shoot('from-service');
		await press1('Copy now');
		await expect(controls).toContainText('Copied and compared.');
		await page.keyboard.press('Escape');
		assert.deepEqual(visibleFiles(returned), afterEditing);
		assert.deepEqual(everyByte(), folderBefore);
		return { shownAsUsed: used.match(/[\d.,]+ \w+ of [\d.,]+ \w+ used/)?.[0] };
	});
	await context.close();

	await step('the search finds a word that was let out on purpose', async () => {
		const from = site.position();
		await startBrowser('control');
		await page.goto(`${site.origin}/impressum`);
		await page.evaluate(async (word) => {
			localStorage.setItem('let-out', word);
			await fetch('/let-out', { method: 'POST', body: word });
		}, words.paragraph);
		await context.close();
		const requests = wordsIn(site.everything().subarray(from), words);
		const { found } = readNetLog(netLogs.pop() ?? '', words);
		const kept = Object.values(tracesBelow(join(home, 'control'), words)).flat();
		assert.deepEqual([requests, found, [...new Set(kept)]], Array(3).fill(['paragraph']));
		controlFrom = from;
	});
	await step('nothing private outside the folders', async () => {
		const sent = site.everything().subarray(0, controlFrom);
		const requests = wordsIn(sent, words);
		const browsers = netLogs.map((path) => readNetLog(path, words));
		const kept = Object.fromEntries(['first', 'second'].map((name) => [name, tracesBelow(join(home, name), words)]));
		assert.deepEqual([requests, browsers.flatMap(({ found }) => found), kept], [[], [], { first: {}, second: {} }]);
		return {
			sentBytesRead: sent.length,
			hostsTheBrowserAsked: [...new Set(browsers.flatMap(({ hosts }) => hosts))],
			netLogEvents: browsers.reduce((sum, { events }) => sum + events, 0),
			profileFilesRead: ['first', 'second'].reduce((sum, name) => sum + filesBelow(join(home, name)).length, 0),
			pageErrors,
		};
	});
} catch {
	failed = true;
} finally {
	await context?.close().catch(() => {});
	site.close();
	if (values.keep) console.info(home);
	else rmSync(home, { recursive: true, force: true });
}
if (values.write && !failed) writeFileSync(resolve(values.write), `${JSON.stringify(findings, null, '\t')}\n`);
process.exit(failed ? 1 : 0);

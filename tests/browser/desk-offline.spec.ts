import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { CONSENT_COOKIE } from '../../src/lib/analytics/consent-cookie.ts';
import {
	choose,
	connect,
	desk,
	files,
	mode,
	newDocument,
	pretendFolderPicker,
	row,
	status,
	text,
	writeFile,
} from './local-desk.ts';
import { openRelease, type Release } from './next-release.ts';

/** The Desk on this device without a connection, with the real service worker. Needs a production build: `docs/blueprint/testing/strategy.md`. */

const DESK = '/showcases/desk';
const SECRET = /secret/i;

let site: Release;
/** While true, the server drops every connection, for pages and the worker alike. */
let gone = false;
let asked: string[] = [];
/** A release whose worker has a version of its own. */
let nextWorker: string | undefined;

test.beforeEach(async ({ baseURL, context }) => {
	gone = false;
	asked = [];
	nextWorker = undefined;
	site = await openRelease(baseURL ?? '', (incoming, outgoing) => {
		asked.push(`${incoming.method} ${incoming.url}`);
		if (gone) outgoing.destroy();
		else if (nextWorker && incoming.url === '/service-worker.js')
			outgoing.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-cache' }).end(nextWorker);
		else return false;
		return true;
	});
	await context.addCookies([{ name: CONSENT_COOKIE, value: 'necessary', url: site.origin }]);
});
test.afterEach(() => site.close());

async function loseConnection(context: BrowserContext) {
	gone = true;
	await context.setOffline(true);
}

async function findConnection(context: BrowserContext) {
	gone = false;
	await context.setOffline(false);
}

async function openTab(context: BrowserContext, address = DESK) {
	const page = await context.newPage();
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await pretendFolderPicker(page);
	await page.goto(site.origin + address);
	return { page, errors };
}

async function openLocal(context: BrowserContext) {
	const opened = await openTab(context);
	await expect(async () => {
		await mode(opened.page, 'This device').click();
		await expect(desk(opened.page)).toBeVisible({ timeout: 1000 });
	}).toPass();
	return opened;
}

const readiness = (page: Page, state: string) => desk(page).locator(`[data-offline="${state}"]`);
const makeAvailable = (page: Page) => desk(page).getByRole('button', { name: 'Make available offline' });

async function prepare(page: Page) {
	await makeAvailable(page).click();
	await expect(readiness(page, 'ready')).toHaveText('Opens without a connection in this browser');
}

async function reconnect(page: Page) {
	await desk(page).getByRole('button', { name: 'Choose folder' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Reconnect' }).click();
	await dialog.getByRole('button', { name: 'Done' }).click();
}

const cached = (page: Page) =>
	page.evaluate(async () => {
		const found: Record<string, string[]> = {};
		for (const name of await caches.keys())
			found[name] = (await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname);
		return found;
	});

const copies = async (page: Page) => Object.keys(await cached(page)).filter((name) => name.startsWith('offline-desk-'));

const waits = (page: Page) =>
	page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));

const cell = (page: Page, column: number, line: number) =>
	desk(page)
		.getByRole('grid')
		.locator('tbody tr')
		.nth(line)
		.locator('td')
		.nth(column + 1);

async function edit(page: Page, name: string, typed: string) {
	await text(page, name).click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type(typed);
	await page.keyboard.press('ControlOrMeta+s');
	await expect(status(page)).toHaveText('Saved in Velociraptor');
}

test('once prepared it opens without a connection, and text, sheets and CSV files are edited in the folder', async ({
	context,
}) => {
	const before = await openLocal(context);
	await connect(before.page, { remember: true });
	await newDocument(before.page, 'Secret plan', 'first');
	await writeFile(before.page, 'Secret prices.csv', 'item;price\r\n007;1,50\r\n');
	await expect(readiness(before.page, 'missing')).toBeVisible();
	expect(await copies(before.page)).toEqual([]);
	await prepare(before.page);
	await before.page.close();

	await loseConnection(context);
	asked = [];
	const { page, errors } = await openTab(context);
	await expect(page.getByText('You are offline. The Desk on this device works')).toBeVisible();
	await expect(readiness(page, 'ready')).toBeVisible();
	await reconnect(page);

	await row(page, 'Secret plan.md').click();
	await edit(page, 'Secret plan.md', ' **second**');
	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	await expect(desk(page).getByRole('region', { name: 'Notes preview' }).locator('strong')).toHaveText('second');

	await choose(page, 'Secret prices.csv', 'Add to Project');
	await expect(row(page, 'Secret prices.csv')).not.toContainText('not in the project');
	await row(page, 'Secret prices.csv').click();
	await cell(page, 0, 1).click();
	await page.keyboard.type('008');
	await page.keyboard.press('Enter');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');

	await choose(page, 'Secret diary', 'New Spreadsheet');
	await expect(cell(page, 0, 0)).toHaveText('');
	await cell(page, 0, 0).click();
	await page.keyboard.type('=SUM(1,2)');
	await page.keyboard.press('Enter');
	await expect(cell(page, 0, 0)).toHaveText('3');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');

	await desk(page).getByRole('button', { name: 'Backup files' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.keyboard.press('Escape');

	const stored = await files(page);
	expect(stored['Secret plan.md']).toBe('first **second**');
	expect(stored['Secret prices.csv']).toBe('item;price\r\n008;1,50\r\n');
	expect(JSON.parse(stored['Sheet.json']).cells).toEqual({ A1: { v: 3, f: '=SUM(1,2)' } });
	expect(errors).toEqual([]);

	await findConnection(context);
	await expect(page.getByText('This is the offline Desk.')).toBeVisible();
	await page.getByRole('button', { name: 'Reload', exact: true }).click();
	await expect(mode(page, 'This device')).toBeVisible();
	await reconnect(page);
	await row(page, 'Secret plan.md').click();
	await expect(text(page, 'Secret plan.md')).toHaveValue('first **second**');

	const everything = await cached(page);
	const kept = Object.values(everything).flat();
	expect(kept.filter((path) => !/^\/(_app\/immutable\/|icons\/|offline$)/.test(path))).toEqual([]);
	expect(JSON.stringify(everything)).not.toMatch(SECRET);
	expect(asked.filter((request) => SECRET.test(request))).toEqual([]);
});

test('without preparation it says so and gets the offline page, and a prepared one opens in German', async ({
	context,
}) => {
	const { page } = await openLocal(context);
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
	await loseConnection(context);
	await expect(desk(page).getByText('This Desk was not prepared for offline use.')).toBeVisible();
	await expect(makeAvailable(page)).toHaveCount(0);
	const other = await openTab(context);
	await expect(other.page.getByRole('heading', { name: "You're offline" })).toBeVisible();

	await findConnection(context);
	await prepare(page);
	await loseConnection(context);
	const german = await openTab(context, `/de${DESK}`);
	await expect(german.page.getByText('Sie sind offline. Der Desk auf diesem Gerät funktioniert')).toBeVisible();
	await expect(desk(german.page).getByRole('button', { name: 'Ordner auswählen' })).toBeVisible();
	await german.page.goto(`${site.origin}/showcases`);
	await expect(german.page.getByRole('heading', { level: 1 })).toHaveText("You're offline");
	expect(german.errors).toEqual([]);
});

test('a connection lost while preparing leaves no half copy, and it can be asked again', async ({ context }) => {
	const { page } = await openLocal(context);
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
	gone = true;
	await makeAvailable(page).click();
	await expect(readiness(page, 'failed')).toContainText('That did not finish');
	expect(await copies(page)).toEqual([]);
	gone = false;
	await prepare(page);
});

test('text typed when the connection goes is saved to the folder, and stays through a failed save', async ({
	context,
}) => {
	const { page, errors } = await openLocal(context);
	await connect(page);
	await newDocument(page, 'Secret plan');
	await text(page, 'Secret plan.md').fill('typed before the tunnel');
	await expect(status(page)).toHaveText('Not saved yet.');
	await loseConnection(context);
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(await files(page)).toEqual({ 'Secret plan.md': 'typed before the tunnel' });

	await page.evaluate(() => {
		const { createWritable } = FileSystemFileHandle.prototype;
		FileSystemFileHandle.prototype.createWritable = async () => {
			FileSystemFileHandle.prototype.createWritable = createWritable;
			throw new DOMException('full', 'QuotaExceededError');
		};
	});
	await text(page, 'Secret plan.md').fill('typed in the tunnel');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(status(page)).toContainText('Not saved yet.');
	await findConnection(context);
	await expect(text(page, 'Secret plan.md')).toHaveValue('typed in the tunnel');
	await desk(page).getByRole('button', { name: 'Try again' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(await files(page)).toEqual({ 'Secret plan.md': 'typed in the tunnel' });
	expect(errors).toEqual([]);
});

test('a new release renews the copy before it takes over, and leaves unsaved text in the offline Desk alone', async ({
	context,
	request,
}) => {
	const online = await openLocal(context);
	await prepare(online.page);
	const [first] = await copies(online.page);
	await loseConnection(context);
	const { page } = await openTab(context);
	await connect(page);
	await newDocument(page, 'Secret plan', 'first');

	const { version } = await (await request.get('/_app/version.json')).json();
	const worker = await (await request.get('/service-worker.js')).text();
	expect(worker).toContain(version);
	nextWorker = worker.replaceAll(version, 'next-release');
	await findConnection(context);
	await text(page, 'Secret plan.md').fill('not saved while the release arrives');
	await online.page.evaluate(async () => {
		await (await navigator.serviceWorker.ready).update();
	});
	await expect.poll(() => waits(online.page)).toBe(true);
	expect(await copies(online.page)).toEqual([first, 'offline-desk-next-release']);

	await online.page.evaluate(async () => {
		(await navigator.serviceWorker.getRegistration())?.waiting?.postMessage('SKIP_WAITING');
	});
	await expect.poll(() => waits(page)).toBe(false);
	await expect(text(page, 'Secret plan.md')).toHaveValue('not saved while the release arrives');
	await page.keyboard.press('ControlOrMeta+s');
	await expect(status(page)).toHaveText('Saved in Velociraptor');

	await loseConnection(context);
	const after = await openTab(context);
	await expect(readiness(after.page, 'ready')).toBeVisible();
	expect(await files(after.page)).toEqual({ 'Secret plan.md': 'not saved while the release arrives' });
});

test('after site data was cleared it loads online, reconnects to the same files and can be prepared again', async ({
	context,
}) => {
	const { page } = await openLocal(context);
	await connect(page, { remember: true });
	await newDocument(page, 'Secret plan', 'first');
	await prepare(page);
	const devtools = await context.newCDPSession(page);
	await devtools.send('Storage.clearDataForOrigin', {
		origin: site.origin,
		// The pretended folder is itself site data, so everything but that goes.
		storageTypes: 'cookies,local_storage,indexeddb,cache_storage,service_workers',
	});
	await page.close();

	await loseConnection(context);
	const unreachable = await context.newPage();
	await expect(unreachable.goto(site.origin + DESK)).rejects.toThrow();
	await unreachable.close();

	await findConnection(context);
	const again = await openLocal(context);
	await expect(readiness(again.page, 'missing')).toBeVisible();
	await desk(again.page).getByRole('button', { name: 'Choose folder' }).click();
	const dialog = again.page.getByRole('dialog');
	await expect(dialog.getByRole('button', { name: 'Reconnect' })).toHaveCount(0);
	await again.page.evaluate(() =>
		Object.assign(window, {
			showDirectoryPicker: async () =>
				(await (await navigator.storage.getDirectory()).getDirectoryHandle('Plans')).getDirectoryHandle('Velociraptor'),
		}),
	);
	await dialog.getByRole('button', { name: 'Open a workspace' }).click();
	await dialog.getByRole('button', { name: 'Choose folder' }).click();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await row(again.page, 'Secret plan.md').click();
	await expect(text(again.page, 'Secret plan.md')).toHaveValue('first');
	await prepare(again.page);
});

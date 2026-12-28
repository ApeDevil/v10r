import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';

/**
 * The folder is a real browser handle in the browser's private storage, so no native window opens. Words that must
 * stay on the device start with `secret`.
 */
const SECRET = /secret/i;
const PROJECT = 'Plans/Velociraptor/projects/Secret diary';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() =>
		Object.assign(window, {
			showDirectoryPicker: async () =>
				(await navigator.storage.getDirectory()).getDirectoryHandle('Plans', { create: true }),
		}),
	);
});

const desk = (page: Page) => page.getByTestId('local-desk');
const mode = (page: Page, name: string) => page.getByRole('group', { name: 'Which Desk' }).getByText(name);
const tree = (page: Page) => page.getByRole('tree');
const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name });
const text = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const status = (page: Page) => page.locator('[data-status]').filter({ visible: true });

async function openLocalDesk(page: Page) {
	await page.goto('/showcases/desk');
	await expect(async () => {
		await mode(page, 'This device').click();
		await expect(desk(page)).toBeVisible({ timeout: 1000 });
	}).toPass();
}

async function connect(page: Page, { remember = false } = {}) {
	await desk(page).getByRole('button', { name: 'Choose folder' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Create a workspace' }).click();
	if (remember) await dialog.getByText('Remember this folder in this browser').click();
	await dialog.getByRole('button', { name: 'Choose folder' }).click();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await desk(page).getByRole('textbox', { name: 'Project name' }).fill('Secret diary');
	await desk(page).getByRole('button', { name: 'Create', exact: true }).click();
	await expect(row(page, 'Secret diary')).toBeVisible();
}

async function newDocument(page: Page, name: string, content = '') {
	await desk(page).getByRole('button', { name: 'New document' }).click();
	await expect(text(page, 'Untitled.md')).toBeVisible();
	await rename(page, 'Untitled.md', name);
	await expect(text(page, `${name}.md`)).toBeVisible();
	if (!content) return;
	await text(page, `${name}.md`).fill(content);
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');
}

async function rename(page: Page, from: string, to: string) {
	await choose(page, from, 'Rename');
	await typeName(page, to);
}

/** The tree ignores Enter for a moment after the field has opened. */
async function typeName(page: Page, name: string) {
	const field = tree(page).getByRole('textbox');
	await expect(async () => {
		await field.fill(name, { timeout: 500 });
		await field.press('Enter');
		await expect(field).toHaveCount(0, { timeout: 500 });
	}).toPass();
}

async function choose(page: Page, name: string, command: string) {
	await row(page, name).last().click({ button: 'right' });
	await page.getByRole('menuitem', { name: command }).click();
}

const files = (page: Page) =>
	page.evaluate(async (path) => {
		const found: Record<string, string> = {};
		const walk = async (at: FileSystemDirectoryHandle, prefix: string) => {
			for await (const [name, entry] of at.entries()) {
				if (name === '.workspace' || name === 'project.json') continue;
				if (entry.kind === 'directory') await walk(entry as FileSystemDirectoryHandle, `${prefix}${name}/`);
				else found[prefix + name] = await (await (entry as FileSystemFileHandle).getFile()).text();
			}
		};
		let at = await navigator.storage.getDirectory();
		for (const part of path.split('/')) at = await at.getDirectoryHandle(part);
		await walk(at, '');
		return found;
	}, PROJECT);

const writeFile = (page: Page, name: string, content: string) =>
	page.evaluate(
		async ([path, name, content]) => {
			let at = await navigator.storage.getDirectory();
			for (const part of path.split('/')) at = await at.getDirectoryHandle(part);
			const stream = await (await at.getFileHandle(name, { create: true })).createWritable();
			await stream.write(content);
			await stream.close();
		},
		[PROJECT, name, content],
	);

/** Everything a browser keeps for this site by itself, as text. */
const keptByTheBrowser = (page: Page) =>
	page.evaluate(async () => {
		const kept: unknown[] = [
			{ ...localStorage },
			{ ...sessionStorage },
			document.cookie,
			location.href,
			document.title,
		];
		for (const { name = '' } of await indexedDB.databases()) {
			const database = await new Promise<IDBDatabase>((resolve, reject) => {
				const opening = indexedDB.open(name);
				opening.onsuccess = () => resolve(opening.result);
				opening.onerror = () => reject(opening.error);
			});
			for (const store of database.objectStoreNames)
				kept.push(
					name,
					await new Promise((resolve) => {
						const reading = database.transaction(store).objectStore(store).getAll();
						reading.onsuccess = () => resolve(reading.result);
					}),
				);
			database.close();
		}
		return JSON.stringify(kept);
	});

test('works in a folder without an account, a request, or a trace of names and text in the browser', async ({
	page,
}) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await openLocalDesk(page);
	await connect(page);
	const requests: string[] = [];
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));

	await newDocument(page, 'Secret plan', 'secret words');
	expect(await files(page)).toEqual({ 'Secret plan.md': 'secret words' });

	await desk(page).getByRole('button', { name: 'New folder' }).click();
	await typeName(page, 'Secret folder');
	await expect(row(page, 'Secret folder')).toBeVisible();
	await choose(page, 'Secret plan.md', 'Move to');
	await page.getByRole('dialog').getByRole('option', { name: 'Secret folder' }).click();
	await expect.poll(() => files(page)).toEqual({ 'Secret folder/Secret plan.md': 'secret words' });
	await row(page, 'Secret folder').click();

	await text(page, 'Secret plan.md').fill('more secret words');
	await expect(status(page)).toHaveText('Not saved yet.');
	await page.keyboard.press('ControlOrMeta+s');
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(await files(page)).toEqual({ 'Secret folder/Secret plan.md': 'more secret words' });

	const handsOver = requests.filter((request) => !request.startsWith('GET ') || SECRET.test(request));
	expect(handsOver).toEqual([]);
	expect(requests.filter((request) => new URL(request.split(' ')[1]).pathname.startsWith('/api/'))).toEqual([]);
	await page.waitForTimeout(700);
	const kept = await keptByTheBrowser(page);
	expect(kept).toContain('desk-local');
	expect(kept).not.toMatch(SECRET);

	await choose(page, 'Secret plan.md', 'Delete');
	await tree(page).getByRole('button', { name: 'Delete' }).click();
	await expect(text(page, 'Secret plan.md')).toHaveCount(0);
	expect(await files(page)).toEqual({});
	expect(errors).toEqual([]);
});

test('saves by itself after a pause, and says so only then', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan');
	await text(page, 'Secret plan.md').fill('typed');
	await expect(status(page)).toHaveText('Not saved yet.');
	expect(await files(page)).toEqual({ 'Secret plan.md': '' });
	await expect(status(page)).toHaveText('Saved in Velociraptor', { timeout: 15_000 });
	expect(await files(page)).toEqual({ 'Secret plan.md': 'typed' });
});

test('asks which text stays when another program changed the file', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'first');
	await writeFile(page, 'Secret plan.md', 'from another program');
	await text(page, 'Secret plan.md').fill('typed here');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(desk(page).getByRole('alert')).toContainText('nothing was overwritten');
	expect(await files(page)).toEqual({ 'Secret plan.md': 'from another program' });
	await desk(page).getByRole('button', { name: 'Keep my text' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(await files(page)).toEqual({ 'Secret plan.md': 'typed here' });
});

const preview = (page: Page) => desk(page).getByRole('region', { name: 'Notes preview' });

test('previews Markdown without a request, opens linked documents, and keeps files from elsewhere as they are', async ({
	page,
	outsideRequests,
}) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret Plän 🦖');
	await newDocument(page, 'Secret start');
	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	await text(page, 'Secret start.md').fill('# Drawn');
	await expect(preview(page).getByRole('heading', { name: 'Drawn' })).toBeVisible();
	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));
	await text(page, 'Secret start.md').fill(
		[
			'# Secret heading',
			'[next](<Secret Plän 🦖.md>) [nowhere](secret-gone.md) [docs](/docs) [site](https://remote.example/a)',
			'![secret cat](https://remote.example/cat.png)',
			'<iframe src="https://remote.example/frame"></iframe><video poster="https://remote.example/p"></video>',
			'<img src="/api/secret" onerror="document.title = \'secret\'"><div data-read-aloud="">read</div>',
		].join('\n\n'),
	);
	await expect(preview(page).getByRole('heading', { name: 'Secret heading' })).toBeVisible();
	await expect(preview(page).getByText('secret cat')).toBeVisible();
	await expect(preview(page).getByRole('link')).toHaveCount(1);
	for (const words of ['next', 'nowhere', 'docs', 'site']) {
		await preview(page).getByText(words, { exact: true }).hover();
		await page.waitForTimeout(150);
	}
	await preview(page).getByRole('button', { name: 'next' }).click();
	await expect(text(page, 'Secret Plän 🦖.md')).toBeVisible();
	expect(requests).toEqual([]);
	expect(outsideRequests).toEqual([]);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);

	await writeFile(page, 'Secret notes.txt', '\uFEFFfirst\r\nsecond\r\n');
	await page
		.locator('.dock-leaf', { has: tree(page) })
		.getByRole('button', { name: 'Panel commands' })
		.click();
	await page.locator('[data-dropdown-menu-sub-trigger]', { hasText: 'File' }).hover();
	await page.getByRole('menuitem', { name: 'Refresh' }).click();
	await choose(page, 'Secret notes.txt', 'Add to Project');
	await expect(row(page, 'Secret notes.txt')).not.toContainText('not in the project');
	await row(page, 'Secret notes.txt').click();
	await expect(text(page, 'Secret notes.txt')).toHaveValue('first\nsecond\n');
	await text(page, 'Secret notes.txt').press('ControlOrMeta+End');
	await page.keyboard.type('third');
	await expect(text(page, 'Secret notes.txt')).toHaveValue('first\nsecond\nthird');
	await page.keyboard.press('ControlOrMeta+s');
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect((await files(page))['Secret notes.txt']).toBe('first\r\nsecond\r\nthird');
	expect(errors).toEqual([]);
});

test('keeps the cursor from the first key on, and the text when the preview does not load', async ({ page }) => {
	await page.route('**/*DocumentPreview*', (route) => route.abort());
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan');
	await text(page, 'Secret plan.md').click();
	await page.keyboard.type('typed without a pause', { delay: 20 });
	await expect(text(page, 'Secret plan.md')).toHaveValue('typed without a pause');
	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	await expect(preview(page).getByRole('alert')).toContainText('Your text is not affected');
	expect(errors).toEqual([]);
});

test('survives a text whose preview cannot be drawn', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan');
	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	await expect(preview(page)).toBeVisible();
	await text(page, 'Secret plan.md').fill('> '.repeat(20_000));
	await expect(preview(page).getByRole('alert')).toContainText('Your text is not affected');
	await text(page, 'Secret plan.md').fill('short again');
	await desk(page).getByRole('button', { name: 'Hide preview' }).click();
	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	await expect(preview(page)).toHaveText('short again');
});

test('creates a text file, and shows an emptied document as empty', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await choose(page, 'Secret diary', 'New Text File');
	await expect(text(page, 'Untitled.txt')).toHaveValue('');
	await expect(desk(page).getByRole('button', { name: 'Show preview' })).toHaveCount(0);
	await newDocument(page, 'Secret plan', 'words');
	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	await expect(preview(page)).toHaveText('words');
	await text(page, 'Secret plan.md').fill('');
	await expect(preview(page)).toHaveText('');
	await page.keyboard.press('ControlOrMeta+s');
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(await files(page)).toEqual({ 'Secret plan.md': '', 'Untitled.txt': '' });
});

test('keeps the text when access ends, also through the Demo, and saves it after a new permission', async ({
	page,
}) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'first');
	await page.evaluate(() => {
		const { prototype } = FileSystemHandle as unknown as { prototype: Record<string, unknown> };
		const original = FileSystemFileHandle.prototype.getFile;
		let permission = 'prompt';
		prototype.queryPermission = async () => permission;
		prototype.requestPermission = async () => {
			FileSystemFileHandle.prototype.getFile = original;
			permission = 'granted';
			return permission;
		};
		FileSystemFileHandle.prototype.getFile = async () => {
			throw new DOMException('gone', 'NotAllowedError');
		};
	});
	await text(page, 'Secret plan.md').fill('typed on the train');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(desk(page).getByRole('alert')).toContainText('cannot reach the folder any more');
	await expect(desk(page).getByText('Not saved yet: 1')).toBeVisible();

	await mode(page, 'Demo').click();
	await expect(page.getByTestId('guest-desk')).toBeVisible();
	await mode(page, 'This device').click();
	await expect(text(page, 'Secret plan.md')).toHaveValue('typed on the train');

	await desk(page).getByRole('button', { name: 'Reconnect' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(await files(page)).toEqual({ 'Secret plan.md': 'typed on the train' });
});

test('reopens in the same mode after a reload, with nothing but the remembered folder', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page, { remember: true });
	await newDocument(page, 'Secret plan', 'first');
	await page.reload();
	await expect(desk(page)).toBeVisible();
	await expect(page.getByText(SECRET)).toHaveCount(0);
	await desk(page).getByRole('button', { name: 'Choose folder' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Reconnect' }).click();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await row(page, 'Secret plan.md').click();
	await expect(text(page, 'Secret plan.md')).toHaveValue('first');

	await desk(page).getByRole('button', { name: 'Disconnect' }).click();
	await expect(page.getByText(SECRET)).toHaveCount(0);
	await mode(page, 'Demo').click();
	await page.reload();
	await expect(page.getByTestId('guest-desk')).toBeVisible();
});

test('stays as it is when an account signs in and out in another tab', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await newDocument(page, 'Secret plan', 'first');
	let signedIn = false;
	await page.route('**/desk/__data.json*', async (route) => {
		const response = await route.fetch();
		const answer = await response.json();
		for (const node of answer.nodes) {
			const [root] = node?.data ?? [];
			if (root?.session === undefined || !signedIn) continue;
			const at = node.data.length;
			node.data.push(
				{ expiresAt: at + 1, user: at + 2 },
				new Date(Date.now() + 86_400_000).toISOString(),
				{ id: at + 3, email: at + 4, name: at + 3 },
				'ada',
				'ada@example.test',
			);
			root.session = at;
		}
		for (const node of answer.nodes) {
			const [root] = node?.data ?? [];
			if (root?.deskGuest !== undefined) root.deskGuest = node.data.push(!signedIn) - 1;
		}
		await route.fulfill({ response, json: answer });
	});
	for (const [next, label] of [
		[true, 'My account'],
		[false, 'Demo'],
	] as const) {
		signedIn = next;
		await expect(async () => {
			await page.evaluate((signedIn) => {
				if (signedIn) localStorage.setItem('v10r:auth-pending', String(Date.now()));
				else localStorage.clear();
				window.dispatchEvent(new Event('focus'));
			}, signedIn);
			await expect(mode(page, label)).toBeVisible({ timeout: 2000 });
		}).toPass();
		await expect(text(page, 'Secret plan.md')).toHaveValue('first');
		await expect(row(page, 'Secret plan.md')).toBeVisible();
	}
});

test('without folder access it works in this tab, says so, asks before leaving, and moves on as a backup file', async ({
	page,
}) => {
	await page.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'));
	const asksBeforeLeaving = () =>
		page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
	await openLocalDesk(page);
	await expect(desk(page)).toContainText('everything since your last backup file is gone');
	await desk(page).getByRole('button', { name: 'Work only in this tab' }).click();
	const notice = desk(page).getByRole('alert').filter({ hasText: 'Only in this tab' });
	await expect(notice).toBeVisible();
	await desk(page).getByRole('textbox', { name: 'Project name' }).fill('Secret diary');
	await desk(page).getByRole('button', { name: 'Create', exact: true }).click();
	await newDocument(page, 'Secret plan');
	await text(page, 'Secret plan.md').fill('typed in the tab');
	await expect(notice).toContainText('changes that are in no backup file yet');
	expect(await asksBeforeLeaving()).toBe(true);

	await notice.getByRole('button', { name: 'Save a backup file' }).click();
	const download = page.waitForEvent('download');
	await page.getByRole('dialog').getByRole('button', { name: 'Save a backup file' }).click();
	const backup = await (await download).path();
	await page.keyboard.press('Escape');
	await expect(notice).toContainText('No changes since your last backup file');
	await expect(status(page)).toHaveText('Only in this tab');
	expect(await asksBeforeLeaving()).toBe(false);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);

	await page.reload();
	await expect(page.getByText(SECRET)).toHaveCount(0);
	await desk(page).getByRole('button', { name: 'Open a backup' }).click();
	const dialog = page.getByRole('dialog');
	await dialog
		.locator('input[type=file]')
		.first()
		.setInputFiles({
			name: 'backup.zip',
			mimeType: 'application/zip',
			buffer: await readFile(backup),
		});
	await dialog.getByRole('button', { name: 'Open in this tab' }).click();
	await expect(dialog).toContainText('Added');
	await page.keyboard.press('Escape');
	await row(page, 'Secret plan.md').click();
	await expect(text(page, 'Secret plan.md')).toHaveValue('typed in the tab');
});

test('a link to an account panel opens the account Desk', async ({ page }) => {
	await openLocalDesk(page);
	await page.goto('/showcases/desk?open=bot');
	await expect(page.getByTestId('guest-desk')).toBeVisible();
	await expect(desk(page)).toHaveCount(0);
});

for (const locale of ['', '/de', '/ru'])
	test(`fits a phone at ${locale || '/'}`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await page.goto(`${locale}/showcases/desk`);
		await page.evaluate(() => localStorage.setItem('desk-mode', 'local'));
		await page.reload();
		await expect(desk(page).getByRole('button').first()).toBeVisible();
		const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		expect(sideways).toBeLessThanOrEqual(0);
	});

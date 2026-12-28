import { readFile } from 'node:fs/promises';
import { expect, test } from './fixed-conditions.ts';
import {
	choose,
	connect,
	desk,
	files,
	keptByTheBrowser,
	mode,
	newDocument,
	openLocalDesk,
	pretendFolderPicker,
	row,
	status,
	text,
	tree,
	typeName,
	writeFile,
} from './local-desk.ts';

/** Words that must stay on the device start with `secret`. */
const SECRET = /secret/i;

test.beforeEach(({ page }) => pretendFolderPicker(page));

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

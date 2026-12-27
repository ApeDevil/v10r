import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';

/** Needs the dev server: no page has the dialog yet. The folder is a real handle in the browser's private storage. */
type Fixture = Awaited<
	ReturnType<typeof import('../../src/lib/components/workspace/backup-dialog.fixture.ts').openBackupDialog>
>;
type BackupWindow = { fixture: Fixture };

const PLANS = { 'notes/plan.md': '\uFEFFGrüße, 日本語\r\n', 'table.csv': 'a;b\n' };

async function openDialog(page: Page, folder: string | null, path = '/impressum') {
	await page.goto(path);
	await page.evaluate(async (name) => {
		const handle = name && (await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true }));
		const source = '/src/lib/components/workspace/backup-dialog.fixture.ts';
		const { openBackupDialog } = await import(/* @vite-ignore */ source);
		const fixture = await openBackupDialog(document.documentElement.lang || 'en', handle || null);
		Object.assign(window, { fixture });
	}, folder);
	return page.getByRole('dialog');
}

const addProject = (page: Page, name: string, texts: Record<string, string>) =>
	page.evaluate(([name, texts]) => (window as unknown as BackupWindow).fixture.addProject(name, texts), [
		name,
		texts,
	] as const);
const texts = (page: Page) => page.evaluate(() => (window as unknown as BackupWindow).fixture.texts());

async function saveBackup(page: Page) {
	const started = page.waitForEvent('download');
	await page.getByRole('dialog').getByRole('button', { name: 'Save a backup file' }).click();
	const download = await started;
	expect(download.suggestedFilename()).toMatch(/^workspace-backup-\d{4}-\d\d-\d\d-\d{4}\.zip$/);
	return {
		name: download.suggestedFilename(),
		mimeType: 'application/zip',
		buffer: await readFile(await download.path()),
	};
}

function watchRequests(page: Page) {
	const requests: string[] = [];
	page.on('request', (request) => {
		const { pathname } = new URL(request.url());
		if (request.method() !== 'GET' || pathname.startsWith('/api/')) requests.push(`${request.method()} ${pathname}`);
	});
	return requests;
}

/** Without the scroll positions the router keeps for every page. */
const storedInBrowser = (page: Page) =>
	page.evaluate(async () => {
		const databases = (await indexedDB.databases()).map(({ name }) => name);
		const session = Object.entries(sessionStorage).filter(([key]) => !key.startsWith('sveltekit:'));
		return JSON.stringify([{ ...localStorage }, session, databases, document.cookie]);
	});

test('takes a folder workspace into a fresh one, byte for byte and without sending anything', async ({ page }) => {
	let dialog = await openDialog(page, 'First');
	await addProject(page, 'Plans', PLANS);
	const requests = watchRequests(page);
	await expect(dialog).toContainText('Earlier versions and unsaved text are not in it');
	await expect(dialog).toContainText('are not a backup');
	const backup = await saveBackup(page);
	await expect(dialog).toContainText('Download started');
	await expect(dialog).toContainText('does not tell us whether the file arrived');
	expect(requests).toEqual([]);

	dialog = await openDialog(page, 'Second');
	await dialog.locator('input[type=file]').setInputFiles(backup);
	await dialog.getByRole('button', { name: 'Add to this workspace' }).click();
	await expect(dialog).toContainText('Added');
	expect(await texts(page)).toEqual({ 'Plans/notes/plan.md': PLANS['notes/plan.md'], 'Plans/table.csv': 'a;b\n' });
});

test('leaves a project that is already there alone and adds a separate copy on request', async ({ page }) => {
	const dialog = await openDialog(page, 'Mine');
	await addProject(page, 'Plans', PLANS);
	const backup = await saveBackup(page);
	await dialog.getByRole('button', { name: 'Back' }).click();
	await dialog.locator('input[type=file]').setInputFiles(backup);
	await dialog.getByRole('button', { name: 'Add to this workspace' }).click();
	await expect(dialog).toContainText('already here. We left it as it is');
	expect(Object.keys(await texts(page))).toHaveLength(2);
	await dialog.getByRole('button', { name: 'Add as a separate copy' }).click();
	await expect(dialog).toContainText('Added');
	expect(Object.keys(await texts(page))).toHaveLength(4);
});

test('refuses damaged and foreign files and can be tried again', async ({ page }) => {
	const dialog = await openDialog(page, 'Mine');
	await addProject(page, 'Plans', PLANS);
	const backup = await saveBackup(page);
	await dialog.getByRole('button', { name: 'Back' }).click();
	const input = dialog.locator('input[type=file]');
	await input.setInputFiles({ ...backup, buffer: Buffer.from('not an archive, only some text') });
	await expect(dialog).toContainText('not a backup file from here');
	const changed = Buffer.from(backup.buffer);
	changed[changed.indexOf('a;b')] ^= 1;
	await input.setInputFiles({ ...backup, buffer: changed });
	await expect(dialog).toContainText('incomplete or was changed');
	await input.setInputFiles(backup);
	await expect(dialog).toContainText('complete and unchanged');
	expect(Object.keys(await texts(page))).toHaveLength(2);
});

test('without a folder it warns first, works in the tab, and asks before unsaved work is left', async ({ page }) => {
	await page.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'));
	const dialog = await openDialog(page, null);
	const before = await storedInBrowser(page);
	const requests = watchRequests(page);
	await expect(dialog.getByRole('alert')).toContainText('or the browser or device crashes');
	await expect(dialog.getByRole('button', { name: 'Save a backup file' })).toHaveCount(0);
	await dialog
		.locator('input[type=file]')
		.last()
		.setInputFiles([
			{ name: 'letter.md', mimeType: 'text/markdown', buffer: Buffer.from('Dear 日本') },
			{ name: 'program.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('x') },
		]);
	await expect(dialog).toContainText('Files opened in this tab: 1');
	await expect(dialog).toContainText('program.exe');
	await page.keyboard.press('Escape');
	const notice = page.getByRole('alert').filter({ hasText: 'Only in this tab' });
	await expect(notice).toContainText('No changes since your last backup file');

	const asksBeforeLeaving = () =>
		page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
	await addProject(page, 'New', { 'a.md': 'typed here' });
	await expect(notice).toContainText('changes that are in no backup file yet');
	// The router answers only once the page behind the dialog has started.
	await expect.poll(asksBeforeLeaving).toBe(true);

	await notice.getByRole('button', { name: 'Save a backup file' }).press('Enter');
	const backup = await saveBackup(page);
	await page.keyboard.press('Escape');
	await expect(notice).toContainText('No changes since your last backup file');
	expect(await asksBeforeLeaving()).toBe(false);
	expect(requests).toEqual([]);
	expect(await storedInBrowser(page)).toBe(before);

	const later = await openDialog(page, null);
	await later.locator('input[type=file]').first().setInputFiles(backup);
	for (const button of await later.getByRole('button', { name: 'Open in this tab' }).all())
		await expect(button).toBeEnabled();
	await later.getByRole('button', { name: 'Open in this tab' }).first().click();
	await expect(later.getByRole('button', { name: 'Open in this tab' })).toHaveCount(1);
	await later.getByRole('button', { name: 'Open in this tab' }).click();
	await expect(later.getByRole('button', { name: 'Open in this tab' })).toHaveCount(0);
	expect(await texts(page)).toEqual({ 'Opened files/letter.md': 'Dear 日本', 'New/a.md': 'typed here' });
});

test('says what a backup leaves out', async ({ page }) => {
	const dialog = await openDialog(page, 'Mine');
	await addProject(page, 'Plans', PLANS);
	await page.evaluate(async () => {
		const mine = await (await navigator.storage.getDirectory()).getDirectoryHandle('Mine');
		const plans = await (await mine.getDirectoryHandle('projects')).getDirectoryHandle('Plans');
		await plans.removeEntry('table.csv');
	});
	const backup = await saveBackup(page);
	await expect(dialog).toContainText('This backup is not complete');
	await expect(dialog).toContainText('table.csv');
	await dialog.getByRole('button', { name: 'Back' }).click();
	await dialog.locator('input[type=file]').setInputFiles(backup);
	await expect(dialog).toContainText('Files missing since the backup was made: 1');
});

for (const path of ['/de/impressum', '/ru/impressum'])
	test(`fits a phone at ${path}`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		const dialog = await openDialog(page, null, path);
		await expect(dialog.locator('input[type=file]')).toHaveCount(2);
		const sideways = await dialog.evaluate((element) => element.scrollWidth - element.clientWidth);
		expect(sideways).toBeLessThanOrEqual(0);
	});

import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';

/**
 * The folders here are real browser handles in the browser's private storage, so no native window opens. The native
 * windows are covered by `scripts/workspace/setup-dialog/probe.ts`. Needs the dev server, which serves the fixture; `desk-local.spec.ts` uses the dialog where it lives.
 */
interface SetupWindow {
	picks: (string | null)[];
	connections: { name: string; workspace: string }[];
}

async function openDialog(page: Page, path = '/impressum') {
	await page.goto(path);
	await page.evaluate(async () => {
		const setup = window as unknown as SetupWindow;
		setup.picks = [];
		setup.connections = [];
		if ('showDirectoryPicker' in window)
			Object.assign(window, {
				showDirectoryPicker: async () => {
					const name = setup.picks.shift();
					if (!name) throw new DOMException('closed', 'AbortError');
					return (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
				},
			});
		const fixture = '/src/lib/components/workspace/setup-dialog.fixture.ts';
		const { openSetupDialog } = await import(/* @vite-ignore */ fixture);
		openSetupDialog(
			document.documentElement.lang || 'en',
			(connection: { folder: { name: string }; workspace: string }) =>
				setup.connections.push({ name: connection.folder.name, workspace: connection.workspace }),
		);
	});
	return page.getByRole('dialog');
}

const willPick = (page: Page, ...names: (string | null)[]) =>
	page.evaluate((next) => (window as unknown as SetupWindow).picks.push(...next), names);
const connections = (page: Page) => page.evaluate(() => (window as unknown as SetupWindow).connections);

const writeFile = (page: Page, folder: string, name: string, text: string) =>
	page.evaluate(
		async ([folder, name, text]) => {
			let at = await navigator.storage.getDirectory();
			for (const part of folder.split('/')) at = await at.getDirectoryHandle(part, { create: true });
			const stream = await (await at.getFileHandle(name, { create: true })).createWritable();
			await stream.write(text);
			await stream.close();
		},
		[folder, name, text],
	);

const filesIn = (page: Page, folder: string) =>
	page.evaluate(async (folder) => {
		const found: string[] = [];
		const walk = async (at: FileSystemDirectoryHandle, prefix: string) => {
			for await (const [name, entry] of at.entries())
				if (entry.kind === 'directory') await walk(entry as FileSystemDirectoryHandle, `${prefix}${name}/`);
				else found.push(prefix + name);
		};
		await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle(folder), '');
		return found.sort();
	}, folder);

test('creates a workspace inside a chosen folder after saying what can be lost, without sending anything', async ({
	page,
}) => {
	const dialog = await openDialog(page);
	await writeFile(page, 'Plans', 'taxes.txt', 'private');
	const requests: string[] = [];
	page.on('request', (request) => {
		const { pathname } = new URL(request.url());
		if (request.method() !== 'GET' || pathname.startsWith('/api/')) requests.push(`${request.method()} ${pathname}`);
	});
	await dialog.getByRole('button', { name: 'Create a workspace' }).click();
	await expect(dialog.getByRole('alert')).toContainText('We keep no copy');
	await expect(dialog.getByRole('radio', { name: /Inside a folder I choose/ })).toBeChecked();
	await expect(dialog).toContainText('read and change everything in the folder you choose');
	await dialog.getByRole('textbox', { name: 'Name' }).fill('My plans');
	await willPick(page, 'Plans');
	await dialog.getByRole('button', { name: 'Choose folder' }).click();
	await expect(dialog).toHaveCount(0);
	expect(await filesIn(page, 'Plans')).toEqual(['My plans/workspace.json', 'taxes.txt']);
	expect((await connections(page)).map(({ name }) => name)).toEqual(['My plans']);
	expect(requests).toEqual([]);
	const again = await openDialog(page);
	await expect(again.getByRole('button', { name: 'Create a workspace' })).toBeVisible();
	await expect(again.getByRole('button', { name: 'Reconnect' })).toHaveCount(0);
});

test('explains a closed window and a folder that is not empty, and can be tried again', async ({ page }) => {
	const dialog = await openDialog(page);
	await writeFile(page, 'Full', 'taxes.txt', 'private');
	await willPick(page, null, 'Full', 'Empty');
	await dialog.getByRole('button', { name: 'Create a workspace' }).click();
	await dialog.getByRole('radio', { name: /In an empty folder/ }).click();
	const choose = dialog.getByRole('button', { name: 'Choose folder' });
	await choose.click();
	await expect(dialog).toContainText('No folder was connected');
	await choose.click();
	await expect(dialog).toContainText('already contains something');
	expect(await filesIn(page, 'Full')).toEqual(['taxes.txt']);
	await choose.click();
	await expect(dialog).toHaveCount(0);
	expect((await connections(page)).map(({ name }) => name)).toEqual(['Empty']);
});

test('offers a workspace that is already there instead of making another', async ({ page }) => {
	const dialog = await openDialog(page);
	const manifest = JSON.stringify({ kind: 'portable-workspace', format: 1, id: 'existing-one' });
	await writeFile(page, 'Plans/Velociraptor', 'workspace.json', manifest);
	await willPick(page, 'Plans');
	await dialog.getByRole('button', { name: 'Create a workspace' }).click();
	await dialog.getByRole('textbox', { name: 'Name' }).fill('Velociraptor');
	await dialog.getByRole('button', { name: 'Choose folder' }).click();
	await expect(dialog).toContainText('We found one in Velociraptor and changed nothing');
	await dialog.getByRole('button', { name: 'Open this one' }).click();
	await expect(dialog).toHaveCount(0);
	expect((await connections(page)).map(({ workspace }) => workspace)).toEqual(['existing-one']);
	expect(await filesIn(page, 'Plans')).toEqual(['Velociraptor/workspace.json']);
});

test('goes on in a remembered folder, says when it was deleted, and forgets', async ({ page }) => {
	let dialog = await openDialog(page);
	await willPick(page, 'Plans');
	await dialog.getByRole('button', { name: 'Create a workspace' }).click();
	await dialog.getByRole('textbox', { name: 'Name' }).fill('Velociraptor');
	await dialog.getByRole('button', { name: 'Choose folder' }).click();
	await expect(dialog).toHaveCount(0);
	const [{ workspace }] = await connections(page);
	await page.evaluate(async (workspace) => {
		const source = '/src/lib/workspace/remembered-folders.ts';
		const { rememberFolder } = await import(/* @vite-ignore */ source);
		const plans = await (await navigator.storage.getDirectory()).getDirectoryHandle('Plans');
		await rememberFolder(await plans.getDirectoryHandle('Velociraptor'), workspace);
	}, workspace);

	dialog = await openDialog(page);
	await dialog.getByRole('button', { name: 'Reconnect' }).click();
	await expect(dialog).toHaveCount(0);
	expect(await connections(page)).toEqual([{ name: 'Velociraptor', workspace }]);

	await page.evaluate(async () => {
		const plans = await (await navigator.storage.getDirectory()).getDirectoryHandle('Plans');
		await plans.removeEntry('Velociraptor', { recursive: true });
	});
	dialog = await openDialog(page);
	await expect(dialog).toContainText('The folder is no longer there');
	await expect(dialog.getByRole('button', { name: 'Reconnect' })).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Forget' }).click();
	await expect(dialog.getByRole('button', { name: 'Forget' })).toHaveCount(0);
	expect(await connections(page)).toEqual([]);
});

test('uses a folder of notes after saying what is in it, and leaves the notes where they are', async ({ page }) => {
	const dialog = await openDialog(page);
	await writeFile(page, 'Notes', 'garden.md', '# Garden');
	await writeFile(page, 'Notes/2026', 'trip.txt', 'Lisbon');
	await writeFile(page, 'Notes', 'photo.jpg', 'x');
	await willPick(page, 'Notes');
	await dialog.getByRole('button', { name: 'Open a folder' }).click();
	await dialog.getByRole('button', { name: 'Choose folder' }).click();
	await expect(dialog).toContainText('garden.md');
	await expect(dialog).toContainText('2026/trip.txt');
	expect(await filesIn(page, 'Notes')).toEqual(['2026/trip.txt', 'garden.md', 'photo.jpg']);
	await dialog.getByRole('button', { name: 'Use this folder' }).click();
	await expect(dialog).toHaveCount(0);
	expect((await connections(page)).map(({ name }) => name)).toEqual(['Notes']);
	expect(await filesIn(page, 'Notes')).toEqual(expect.arrayContaining(['2026/trip.txt', 'garden.md', 'photo.jpg']));
});

test('works with the keyboard alone and keeps the focus in the dialog', async ({ page }) => {
	const dialog = await openDialog(page);
	await willPick(page, 'Plans');
	const create = dialog.getByRole('button', { name: 'Create a workspace' });
	await create.focus();
	await page.keyboard.press('Enter');
	await expect(dialog.getByRole('heading', { name: 'Create a workspace' })).toBeVisible();
	await page.keyboard.press('Tab');
	await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(dialog.getByRole('radio', { name: /Inside a folder I choose/ })).toBeFocused();
	for (const _ of ['back', 'choose']) await page.keyboard.press('Tab');
	await expect(dialog.getByRole('button', { name: 'Choose folder' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(dialog).toHaveCount(0);
	expect(await connections(page)).toHaveLength(1);
});

test('says so where the browser has no folder picker', async ({ page }) => {
	await page.addInitScript(() => Reflect.deleteProperty(window, 'showDirectoryPicker'));
	const dialog = await openDialog(page);
	await expect(dialog).toContainText('This browser cannot work in a folder');
	await expect(dialog.getByRole('button', { name: 'Create a workspace' })).toHaveCount(0);
});

for (const { path, create } of [
	{ path: '/de/impressum', create: 'Arbeitsbereich anlegen' },
	{ path: '/ru/impressum', create: 'Создать рабочее пространство' },
])
	test(`fits a phone at ${path}`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		const dialog = await openDialog(page, path);
		await dialog.getByRole('button', { name: create }).click();
		await expect(dialog.getByRole('radio')).toHaveCount(2);
		const sideways = await dialog.evaluate((element) => element.scrollWidth - element.clientWidth);
		expect(sideways).toBeLessThanOrEqual(0);
	});

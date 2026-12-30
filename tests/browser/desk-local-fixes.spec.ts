import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';
import {
	choose,
	connect,
	desk,
	files,
	newDocument,
	openLocalDesk,
	PROJECT,
	pretendFolderPicker,
	refresh,
	rename,
	row,
	status,
	text,
	writeFile,
} from './local-desk.ts';

test.beforeEach(async ({ page }) => {
	await pretendFolderPicker(page);
	await openLocalDesk(page);
	await connect(page);
});

const comeBack = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('focus')));
const importFiles = (page: Page, given: Record<string, string>) =>
	desk(page)
		.locator('input[type=file]')
		.setInputFiles(
			Object.entries(given).map(([name, content]) => ({
				name,
				mimeType: 'application/octet-stream',
				buffer: Buffer.from(content),
			})),
		);

test('shows a change from another program on return, and keeps both texts when they differ', async ({ page }) => {
	await newDocument(page, 'Plan', 'first');
	await writeFile(page, 'Plan.md', 'from another program');
	await comeBack(page);
	await expect(text(page, 'Plan.md')).toHaveValue('from another program');
	await expect(status(page)).toHaveText('Updated from the file');

	await writeFile(page, 'Plan.md', 'their words');
	await text(page, 'Plan.md').fill('my words');
	await page.keyboard.press('ControlOrMeta+s');
	const conflict = desk(page).getByRole('alert');
	await expect(conflict.locator('mark')).toHaveText(['their', 'my']);
	await conflict.getByRole('button', { name: 'Keep both' }).click();
	await expect(text(page, 'Plan copy.md')).toHaveValue('my words');
	expect(await files(page)).toEqual({ 'Plan.md': 'their words', 'Plan copy.md': 'my words' });
});

test('brings a deleted document back, at once and later', async ({ page }) => {
	await newDocument(page, 'Plan', 'words');
	const remove = async () => {
		await choose(page, 'Plan.md', 'Delete');
		await page.getByRole('tree').getByRole('button', { name: 'Delete' }).click();
		await expect(row(page, 'Plan.md')).toHaveCount(0);
	};
	await remove();
	await desk(page).getByRole('button', { name: 'Undo' }).click();
	await expect(row(page, 'Plan.md')).toBeVisible();
	expect(await files(page)).toEqual({ 'Plan.md': 'words' });

	await remove();
	await desk(page).getByRole('button', { name: 'Recently deleted' }).click();
	const deleted = page.getByRole('dialog', { name: 'Recently deleted' });
	await deleted.getByRole('button', { name: 'Restore' }).click();
	await expect(row(page, 'Plan.md')).toBeVisible();
	expect(await files(page)).toEqual({ 'Plan.md': 'words' });
});

test('restores an earlier version, and the current text becomes one', async ({ page }) => {
	await newDocument(page, 'Plan', 'words');
	await text(page, 'Plan.md').fill('else');
	await expect.poll(() => files(page)).toEqual({ 'Plan.md': 'else' });
	await choose(page, 'Plan.md', 'Earlier versions');
	const versions = page.getByRole('dialog', { name: /Earlier versions/ });
	await versions.getByRole('button', { name: /5 bytes/ }).click();
	await versions.getByRole('button', { name: 'Restore' }).click();
	await expect(text(page, 'Plan.md')).toHaveValue('words');
	await expect.poll(() => files(page)).toEqual({ 'Plan.md': 'words' });
	await choose(page, 'Plan.md', 'Earlier versions');
	await versions.getByRole('button', { name: /4 bytes/ }).click();
	await expect(versions).toContainText('else');
});

test('imports files, adds what lies in the folder, and explains what cannot be opened', async ({ page }) => {
	await importFiles(page, { 'garden.md': '# Garden', 'tool.exe': 'x' });
	await expect(text(page, 'garden.md')).toHaveValue('# Garden');
	await expect(desk(page).getByRole('alert')).toContainText('Not added: other files (1).');

	await writeFile(page, 'one.md', 'budget for the trip');
	await writeFile(page, 'two.txt', 'nothing');
	await comeBack(page);
	await desk(page).getByRole('button', { name: 'Add all' }).click();
	await expect(row(page, 'one.md')).not.toContainText('not in the project');
	await expect(row(page, 'two.txt')).not.toContainText('not in the project');

	const search = desk(page).getByRole('searchbox', { name: 'Find in documents' });
	await search.fill('budg');
	await desk(page).getByRole('button', { name: 'one.md' }).click();
	await expect(text(page, 'one.md')).toHaveValue('budget for the trip');
});

test('drops files into the folder under the pointer', async ({ page }) => {
	await desk(page).getByRole('button', { name: 'New folder' }).click();
	const field = page.getByRole('tree').getByRole('textbox');
	await expect(async () => {
		await field.press('Enter', { timeout: 500 });
		await expect(field).toHaveCount(0, { timeout: 500 });
	}).toPass();
	const transfer = await page.evaluateHandle(() => {
		const data = new DataTransfer();
		data.items.add(new File(['dropped'], 'note.md'));
		return data;
	});
	const folder = page.locator('[data-node^="folder:"]').first();
	await folder.dispatchEvent('dragover', { dataTransfer: transfer });
	await folder.dispatchEvent('drop', { dataTransfer: transfer });
	await expect.poll(async () => Object.entries(await files(page))).toContainEqual(['New folder/note.md', 'dropped']);
});

test('offers to correct links when a document gets another name', async ({ page }) => {
	await newDocument(page, 'Plan', 'words');
	await importFiles(page, { 'start.md': 'See [the plan](Plan.md).' });
	await expect(text(page, 'start.md')).toBeVisible();
	await rename(page, 'Plan.md', 'Big plan');
	await desk(page).getByRole('button', { name: 'Update links' }).click();
	await expect.poll(async () => (await files(page))['start.md']).toMatch(/\(<?Big(%20| )plan\.md>?\)/);
	await expect(text(page, 'start.md')).toHaveValue(/Big/);
});

test('makes a copied project a project of its own', async ({ page }) => {
	await newDocument(page, 'Plan', 'words');
	await page.evaluate(async (path) => {
		const parts = path.split('/');
		let projects = await navigator.storage.getDirectory();
		for (const part of parts.slice(0, -1)) projects = await projects.getDirectoryHandle(part);
		const copy = async (from: FileSystemDirectoryHandle, to: FileSystemDirectoryHandle) => {
			for await (const [name, entry] of from.entries()) {
				if (entry.kind === 'directory')
					await copy(entry as FileSystemDirectoryHandle, await to.getDirectoryHandle(name, { create: true }));
				else {
					const stream = await (await to.getFileHandle(name, { create: true })).createWritable();
					await stream.write(await (await (entry as FileSystemFileHandle).getFile()).arrayBuffer());
					await stream.close();
				}
			}
		};
		await copy(
			await projects.getDirectoryHandle(parts.at(-1) ?? ''),
			await projects.getDirectoryHandle('A copy', { create: true }),
		);
	}, PROJECT);
	await refresh(page);
	const message = desk(page).getByRole('alert');
	await expect(message).toHaveCount(1);
	await expect(message).toContainText('A copy');
	await message.getByRole('button', { name: 'Keep both' }).click();
	await expect(message).toHaveCount(0);
	await desk(page)
		.getByRole('button', { name: /^Project:/ })
		.click();
	await expect(page.getByRole('option')).toHaveCount(2);
	await page.keyboard.press('Escape');
	await text(page, 'Plan.md').fill('words again');
	await page.keyboard.press('ControlOrMeta+s');
	await expect(status(page)).toHaveText('Saved in Velociraptor');
});

test('leaves most of a phone to the text, which never moves while a person types', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 780 });
	const field = text(page, 'Untitled.md');
	await desk(page)
		.getByRole('navigation', { name: 'Open panels' })
		.getByRole('button', { name: 'Untitled.md' })
		.click();
	await field.click();
	const before = await field.boundingBox();
	expect(before?.height).toBeGreaterThan(390);
	const tops = new Set<number | undefined>();
	for (const word of ['one ', 'two ', 'three ']) {
		await page.keyboard.type(word, { delay: 30 });
		tops.add((await field.boundingBox())?.y);
	}
	await expect(status(page)).toHaveText('Saved in Velociraptor', { timeout: 15_000 });
	tops.add((await field.boundingBox())?.y);
	expect([...tops]).toEqual([before?.y]);
});

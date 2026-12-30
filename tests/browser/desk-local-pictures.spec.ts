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
	text,
	writeFile,
} from './local-desk.ts';

const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test.beforeEach(async ({ page }) => {
	await pretendFolderPicker(page);
	await openLocalDesk(page);
	await connect(page);
});

const pictureIn = (page: Page) =>
	page.evaluateHandle((content) => {
		const data = new DataTransfer();
		const bytes = Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
		data.items.add(new File([bytes], 'sea.png', { type: 'image/png' }));
		return data;
	}, DOT);

const drawn = (page: Page) =>
	page.locator('section img').evaluateAll((images) => images.map((image) => (image as HTMLImageElement).naturalWidth));

test('puts a dropped and a pasted picture beside the note, shows both, and asks no server', async ({ page }) => {
	await newDocument(page, 'Trip', 'Before\nAfter ![away](https://remote.example/away.png)');
	const asked: string[] = [];
	page.on('request', (request) => asked.push(request.url()));
	const note = text(page, 'Trip.md');
	const transfer = await pictureIn(page);
	await note.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(6, 6));
	await note.dispatchEvent('dragover', { dataTransfer: transfer });
	await note.evaluate((field, dataTransfer) => {
		const clipboardData = dataTransfer as DataTransfer;
		field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
	}, transfer);
	await expect(note).toHaveValue(/^Before!\[sea\]\(sea\.png\)\nAfter/);
	await note.dispatchEvent('drop', { dataTransfer: transfer });
	await expect(note).toHaveValue(/!\[sea 2\]\(<?sea%202\.png>?\)/);

	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	await expect.poll(() => drawn(page)).toEqual([1, 1]);
	await expect(page.locator('section')).toContainText('away');
	expect(asked.filter((url) => url.includes('remote.example'))).toEqual([]);

	await row(page, 'sea.png').dblclick();
	await expect(page.getByRole('dialog', { name: 'sea.png' }).getByRole('img')).toHaveJSProperty('naturalWidth', 1);
	await page.keyboard.press('Escape');
	await rename(page, 'sea.png', 'ocean');
	await expect(row(page, 'ocean.png')).toBeVisible();
	await desk(page).getByRole('button', { name: 'Update links' }).click();
	await expect(note).toHaveValue(/\(ocean\.png\)/);
	await expect.poll(() => drawn(page)).toEqual([1, 1]);

	await choose(page, 'ocean.png', 'Delete');
	await page.getByRole('tree').getByRole('button', { name: 'Delete' }).click();
	await expect(row(page, 'ocean.png')).toHaveCount(0);
	await desk(page).getByRole('button', { name: 'Undo' }).click();
	await expect(row(page, 'ocean.png')).toBeVisible();
});

test('takes files dropped anywhere, says in one line what stayed out, and closes every message', async ({ page }) => {
	const transfer = await page.evaluateHandle(() => {
		const data = new DataTransfer();
		for (const name of ['a.md', 'b.md', 'letter.docx', 'other.docx', 'note.rtf']) data.items.add(new File(['x'], name));
		return data;
	});
	const header = desk(page).locator('header').first();
	await header.dispatchEvent('dragover', { dataTransfer: transfer });
	await header.dispatchEvent('drop', { dataTransfer: transfer });
	await expect(row(page, 'a.md')).toBeVisible();
	const message = desk(page).getByRole('alert');
	await expect(message).toContainText('Not added: Word documents (2), formatted texts (.rtf) (1).');
	await expect(message.getByText('letter.docx, other.docx')).toBeHidden();
	await message.getByText('Details').click();
	await expect(message.getByText('letter.docx, other.docx')).toBeVisible();
	await message.getByRole('button', { name: 'Close message' }).click();
	await expect(message).toHaveCount(0);

	await writeFile(page, 'found.md', 'x');
	await writeFile(page, 'manual.pdf', 'x');
	await refresh(page);
	const outside = desk(page).getByText('not in the project: 2. Of these, 1 can be added.');
	await expect(outside).toBeVisible();
	await desk(page).getByRole('button', { name: 'Close message' }).click();
	await expect(outside).toHaveCount(0);

	await choose(page, 'Secret diary', 'Remove project');
	await expect(desk(page).getByText('delete its folder Velociraptor/projects/Velociraptor')).toBeVisible();
	await desk(page).getByRole('button', { name: 'Close message' }).click();
});

test('asks about a file that another program has renamed, and goes on with it', async ({ page }) => {
	await newDocument(page, 'Plan', 'words that nobody else wrote');
	await page.evaluate(async (path) => {
		let at = await navigator.storage.getDirectory();
		for (const part of path.split('/')) at = await at.getDirectoryHandle(part);
		const stream = await (await at.getFileHandle('Big plan.md', { create: true })).createWritable();
		await stream.write(await (await at.getFileHandle('Plan.md')).getFile());
		await stream.close();
		await at.removeEntry('Plan.md');
		window.dispatchEvent(new Event('focus'));
	}, PROJECT);
	await desk(page).getByRole('button', { name: 'Yes, go on' }).first().click();
	await expect(text(page, 'Big plan.md')).toHaveValue('words that nobody else wrote');
	await text(page, 'Big plan.md').fill('and more');
	await expect.poll(() => files(page)).toEqual({ 'Big plan.md': 'and more' });
});

test('keeps the cursor when another program adds text, and tells documents of one name apart', async ({ page }) => {
	await newDocument(page, 'Plan', 'one two');
	const plan = text(page, 'Plan.md');
	await plan.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(3, 3));
	await writeFile(page, 'Plan.md', 'one two, and three');
	await page.evaluate(() => void window.dispatchEvent(new Event('focus')));
	await expect(plan).toHaveValue('one two, and three');
	expect(await plan.evaluate((field: HTMLTextAreaElement) => field.selectionStart)).toBe(3);

	const folder = await page.evaluateHandle(() => {
		const data = new DataTransfer();
		data.items.add(new File(['x'], 'Plan.md'));
		return data;
	});
	await desk(page).getByRole('button', { name: 'New folder' }).click();
	const field = page.getByRole('tree').getByRole('textbox');
	await expect(async () => {
		await field.press('Enter', { timeout: 500 });
		await expect(field).toHaveCount(0, { timeout: 500 });
	}).toPass();
	const target = page.locator('[data-node^="folder:"]').first();
	await target.dispatchEvent('dragover', { dataTransfer: folder });
	await target.dispatchEvent('drop', { dataTransfer: folder });
	await expect(page.getByRole('tab', { name: 'Plan.md · New folder' })).toBeVisible();
	await expect(page.getByRole('tab', { name: 'Plan.md · Secret diary' })).toBeVisible();
	expect(Object.keys(await files(page)).sort()).toEqual(['New folder/Plan.md', 'Plan.md']);
});

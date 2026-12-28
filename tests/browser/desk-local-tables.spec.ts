import type { Page } from '@playwright/test';
import { expect, test } from './fixed-conditions.ts';
import {
	choose,
	connect,
	desk,
	files,
	keptByTheBrowser,
	openLocalDesk,
	pretendFolderPicker,
	row,
	status,
	writeFile,
} from './local-desk.ts';

const SECRET = /secret/i;

test.beforeEach(({ page }) => pretendFolderPicker(page));

const cell = (page: Page, column: number, line: number) =>
	desk(page)
		.getByRole('grid')
		.locator('tbody tr')
		.nth(line)
		.locator('td')
		.nth(column + 1);

async function typeInCell(page: Page, column: number, line: number, text: string) {
	await cell(page, column, line).click();
	await page.keyboard.type(text);
	await page.keyboard.press('Enter');
}

async function save(page: Page) {
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(status(page)).toHaveText('Saved in Velociraptor');
}

async function openFile(page: Page, name: string, content: string) {
	await writeFile(page, name, content);
	await desk(page).getByRole('button', { name: 'Panel commands' }).first().click();
	await page.getByRole('menuitem', { name: 'File' }).press('ArrowRight');
	await page.getByRole('menuitem', { name: 'Refresh' }).click();
	await expect(row(page, name)).toBeVisible();
	await choose(page, name, 'Add to Project');
	await expect(row(page, name)).not.toContainText('not in the project');
	await row(page, name).click();
}

test('makes a sheet whose formulas, types and text come back from its file', async ({ page }) => {
	const requests: string[] = [];
	await openLocalDesk(page);
	await connect(page);
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));
	await choose(page, 'Secret diary', 'New Spreadsheet');
	await expect(desk(page).getByRole('grid')).toBeVisible();
	await typeInCell(page, 0, 0, '007');
	await typeInCell(page, 0, 1, '1.5');
	await typeInCell(page, 0, 2, '=SUM(A1:A2)');
	await typeInCell(page, 1, 0, 'secret größe');
	await expect(cell(page, 0, 2)).toHaveText('8.5');
	await save(page);
	const stored = JSON.parse((await files(page))['Sheet.json']);
	expect(stored).toEqual({
		kind: 'desk-sheet',
		format: 1,
		cells: { A1: { v: '007' }, B1: { v: 'secret größe' }, A2: { v: 1.5 }, A3: { v: 8.5, f: '=SUM(A1:A2)' } },
	});

	await cell(page, 0, 0).click();
	await page.keyboard.type('half typed');
	await expect(status(page)).toHaveText('Not saved yet.');
	await page.keyboard.press('Escape');
	await expect(status(page)).toHaveText('Saved in Velociraptor');

	await page.waitForTimeout(700);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);
	expect(requests.filter((request) => !request.startsWith('GET ') || SECRET.test(request))).toEqual([]);
	expect(requests.filter((request) => new URL(request.split(' ')[1]).pathname.startsWith('/api/'))).toEqual([]);
});

test('changes one field of a CSV file and leaves every other byte', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	const before = '\uFEFF"Artikel";Preis\r\n"007";1,50\r\n"zwei\r\nZeilen";=1+1';
	await openFile(page, 'Preise.csv', before);
	await expect(cell(page, 0, 1)).toHaveText('007');
	await expect(cell(page, 1, 2)).toHaveText('=1+1');
	await expect(desk(page).getByText('A spreadsheet program may run cells')).toBeVisible();
	await typeInCell(page, 1, 1, '2;75');
	await save(page);
	expect((await files(page))['Preise.csv']).toBe(before.replace('1,50', '"2;75"'));

	await cell(page, 0, 2).click();
	const bar = desk(page).getByRole('textbox', { name: 'A3' });
	await bar.click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('!');
	await page.keyboard.press('Enter');
	await save(page);
	expect((await files(page))['Preise.csv']).toContain('"zwei\r\nZeilen!"');

	await desk(page).getByRole('button', { name: 'Edit as text' }).click();
	const text = desk(page).getByRole('textbox', { name: 'Preise.csv' });
	await text.press('ControlOrMeta+End');
	await page.keyboard.type('\nneu;"');
	await desk(page).getByRole('button', { name: 'Edit as table or form' }).click();
	await expect(desk(page).getByText('Something in this file is not closed')).toBeVisible();
	await text.press('ControlOrMeta+End');
	await page.keyboard.press('Backspace');
	await desk(page).getByRole('button', { name: 'Edit as table or form' }).click();
	await expect(cell(page, 0, 3)).toHaveText('neu');
});

test('puts the stored table back on the screen when another program changed it', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await choose(page, 'Secret diary', 'New CSV Table');
	await typeInCell(page, 0, 0, 'mine');
	await save(page);
	await writeFile(page, 'Table.csv', 'theirs\n');
	await typeInCell(page, 0, 0, 'mine again');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	await expect(desk(page).getByRole('alert')).toContainText('nothing was overwritten');
	expect((await files(page))['Table.csv']).toBe('theirs\n');
	await desk(page).getByRole('button', { name: 'Discard mine, use the file' }).click();
	await expect(cell(page, 0, 0)).toHaveText('theirs');
	expect((await files(page))['Table.csv']).toBe('theirs\n');
});

test('edits a record in the folder without a draft in the browser', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await choose(page, 'Secret diary', 'New Record');
	await desk(page).getByRole('button', { name: 'Add', exact: true }).click();
	await page.keyboard.type('Secret label');
	await save(page);
	const stored = JSON.parse((await files(page))['Record.json']);
	expect(stored).toMatchObject({ format: 1, removed: [], attributes: [{ label: 'Secret label', kind: 'text' }] });
	await page.waitForTimeout(700);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);
});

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
	refresh,
	row,
	status,
	writeFile,
} from './local-desk.ts';

const SECRET = /secret/i;

test.beforeEach(({ page }) => pretendFolderPicker(page));

const cell = (page: Page, column: number, line: number) =>
	desk(page).getByRole('grid').locator('tbody tr').nth(line).getByRole('gridcell').nth(column);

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
	await refresh(page);
	await expect(row(page, name)).toBeVisible();
	await choose(page, name, 'Add to project');
	await expect(row(page, name)).not.toContainText('not in the project');
	await row(page, name).click();
}

test('makes a sheet whose formulas, types and text come back from its file', async ({ page }) => {
	const requests: string[] = [];
	await openLocalDesk(page);
	await connect(page);
	page.on('request', (request) => requests.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));
	await choose(page, 'Secret diary', 'New spreadsheet');
	await expect(desk(page).getByRole('grid')).toBeVisible();
	await typeInCell(page, 0, 0, '007');
	await typeInCell(page, 0, 1, '1.5');
	await typeInCell(page, 0, 2, '=SUM(A1:A2)');
	await typeInCell(page, 1, 0, 'secret größe');
	await expect(cell(page, 0, 2)).toHaveText('1.5');
	await cell(page, 0, 2).click();
	await expect(desk(page).getByText('1 cell is text and was not counted')).toBeVisible();
	await save(page);
	const stored = JSON.parse((await files(page))['Sheet.json']);
	expect(stored).toEqual({
		kind: 'desk-sheet',
		format: 1,
		cells: { A1: { v: '007' }, B1: { v: 'secret größe' }, A2: { v: 1.5 }, A3: { v: 1.5, f: '=SUM(A1:A2)' } },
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
	const bar = desk(page).getByRole('textbox', { name: 'Content of A3' });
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
	await choose(page, 'Secret diary', 'New CSV table');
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

test('compares two versions of a sheet cell by cell, takes both changes and shows an earlier one as a table', async ({
	page,
}) => {
	await openLocalDesk(page);
	await connect(page);
	await choose(page, 'Secret diary', 'New spreadsheet');
	await typeInCell(page, 0, 0, 'Rent');
	await typeInCell(page, 1, 0, '900');
	await save(page);
	const stored = JSON.parse((await files(page))['Sheet.json']);
	stored.cells.C1 = { v: 'paid' };
	await writeFile(page, 'Sheet.json', JSON.stringify(stored));
	await typeInCell(page, 1, 0, '950');
	await desk(page).getByRole('button', { name: 'Save now' }).click();
	const question = desk(page).getByRole('alert').filter({ hasText: 'nothing was overwritten' });
	const differences = question.getByTestId('cell-difference').getByRole('row');
	await expect(differences).toHaveText([/Cell/, /B1\s*900\s*950/, /C1\s*paid\s*empty/]);
	await expect(question).not.toContainText('"v"');
	await question.getByRole('button', { name: 'Take both changes' }).click();
	await expect(cell(page, 2, 0)).toHaveText('paid');
	await expect(cell(page, 1, 0)).toHaveText('950');
	await expect(status(page)).toHaveText('Saved in Velociraptor');
	expect(JSON.parse((await files(page))['Sheet.json']).cells).toMatchObject({ B1: { v: 950 }, C1: { v: 'paid' } });

	await choose(page, 'Sheet', 'Earlier versions');
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('listitem').getByRole('button').first().click();
	const earlier = dialog.getByTestId('earlier-sheet').getByRole('gridcell');
	await expect(earlier.filter({ hasText: 'Rent' })).toBeVisible();
	await earlier.filter({ hasText: 'Rent' }).click();
	await page.keyboard.type('x');
	await expect(earlier.filter({ hasText: 'Rent' })).toBeVisible();
	await dialog.getByRole('button', { name: 'Restore' }).click();
	await expect(cell(page, 1, 0)).toHaveText('900');
});

test('edits a record in the folder without a draft in the browser', async ({ page }) => {
	await openLocalDesk(page);
	await connect(page);
	await choose(page, 'Secret diary', 'New record');
	await desk(page).getByRole('button', { name: 'Add', exact: true }).click();
	await page.keyboard.type('Secret label');
	await save(page);
	const stored = JSON.parse((await files(page))['Record.json']);
	expect(stored).toMatchObject({ format: 1, removed: [], attributes: [{ label: 'Secret label', kind: 'text' }] });
	await page.waitForTimeout(700);
	expect(await keptByTheBrowser(page)).not.toMatch(SECRET);
});

const pressed = (page: Page, key: string) => page.keyboard.press(`ControlOrMeta+${key}`);

async function pasteText(page: Page, text: string) {
	await page.evaluate((value) => navigator.clipboard.writeText(value), text);
	await pressed(page, 'v');
}

const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function newSheet(page: Page, command = 'New Spreadsheet') {
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await openLocalDesk(page);
	await connect(page);
	await choose(page, 'Secret diary', command);
	await expect(desk(page).getByRole('grid')).toBeVisible();
}

test('takes a table of 3 by 10 cells from Excel, and one undo removes it', async ({ page }) => {
	await newSheet(page);
	await typeInCell(page, 1, 1, 'before');
	await cell(page, 1, 1).click();
	const table = Array.from({ length: 10 }, (_, line) => [`Item ${line + 1}`, `${line + 1}`, `=B${line + 2}`]);
	await pasteText(page, `${table.map((line) => line.join('\t')).join('\r\n')}\r\n`);
	for (const [column, line, text] of [
		[1, 1, 'Item 1'],
		[2, 1, '1'],
		[1, 10, 'Item 10'],
		[2, 10, '10'],
		[3, 10, 'Item 10'],
	] as const) {
		await expect(cell(page, column, line)).toHaveText(text);
	}
	await pressed(page, 'c');
	expect((await clipboard(page)).split('\n')).toHaveLength(10);

	await pressed(page, 'z');
	await expect(cell(page, 1, 1)).toHaveText('before');
	await expect(cell(page, 2, 10)).toHaveText('');
	await pressed(page, 'Shift+z');
	await expect(cell(page, 2, 10)).toHaveText('10');
	await pressed(page, 'z');
	await expect(cell(page, 2, 10)).toHaveText('');
	await save(page);
	expect(JSON.parse((await files(page))['Sheet.json']).cells).toEqual({ B2: { v: 'before' } });
});

test('gives a CSV file every byte back when the edits are undone', async ({ page }) => {
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await openLocalDesk(page);
	await connect(page);
	const before = '\uFEFF"Artikel";Preis\r\n"007";1,50\r\n\r\nzwei;"2"';
	await openFile(page, 'Preise.csv', before);
	await typeInCell(page, 0, 1, '8');
	await cell(page, 0, 2).click();
	await pasteText(page, 'neu\t3,75\nmehr\t4');
	await expect(cell(page, 1, 2)).toHaveText('3,75');
	await cell(page, 0, 1).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Insert row above' }).click();
	await expect(cell(page, 0, 2)).toHaveText('8');
	await save(page);
	expect((await files(page))['Preise.csv']).toBe('\uFEFF"Artikel";Preis\r\n;\r\n"8";1,50\r\nneu;3,75\r\nmehr;"4"');
	await cell(page, 0, 0).click();
	for (let step = 0; step < 3; step++) await pressed(page, 'z');
	await expect(cell(page, 0, 3)).toHaveText('zwei');
	await save(page);
	expect((await files(page))['Preise.csv']).toBe(before);
});

test('adds and removes rows and columns by the menus, with the formulas that read them', async ({ page }) => {
	await newSheet(page);
	await typeInCell(page, 0, 0, '1');
	await typeInCell(page, 0, 1, '2');
	await typeInCell(page, 0, 2, '=SUM(A1:A2)');
	await cell(page, 0, 1).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Insert row above' }).click();
	await expect(cell(page, 0, 3)).toHaveText('3');
	await page.keyboard.type('10');
	await page.keyboard.press('Enter');
	await expect(cell(page, 0, 3)).toHaveText('13');
	await desk(page).getByRole('button', { name: 'Rows and columns' }).click();
	await page.getByRole('menuitem', { name: 'Insert column to the left' }).click();
	await expect(cell(page, 1, 3)).toHaveText('13');
	await desk(page).getByRole('button', { name: 'Undo' }).click();
	await expect(cell(page, 0, 3)).toHaveText('13');
});

test('makes a column wider with the mouse and keeps the width in the file', async ({ page }) => {
	await newSheet(page);
	await typeInCell(page, 0, 0, 'A name that needs more room than this');
	const header = desk(page).getByRole('columnheader', { name: 'A', exact: true });
	const box = await header.boundingBox();
	if (!box) throw new Error('No column.');
	await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width + 99, box.y + box.height / 2, { steps: 4 });
	await page.mouse.up();
	await expect.poll(async () => Math.round((await header.boundingBox())?.width ?? 0)).toBeGreaterThan(box.width + 90);
	await save(page);
	const width = JSON.parse((await files(page))['Sheet.json']).columnMeta.A.width;
	expect(width).toBeGreaterThan(box.width + 90);
});

/** What keyboards with an Option or AltGr key, dead keys and input methods hand over: the text without a plain key. */
const insertText = async (page: Page, text: string) => {
	const session = await page.context().newCDPSession(page);
	await session.send('Input.insertText', { text });
	await session.detach();
};

test('keeps the first character whichever way it was typed', async ({ page }) => {
	await newSheet(page);
	for (const [line, first, rest] of [
		[0, '€', '12'],
		[1, '@', 'anna'],
		[2, 'é', 'cole'],
		[3, '日本', ''],
	] as const) {
		await cell(page, 0, line).click();
		await insertText(page, first);
		await page.keyboard.type(rest);
		await page.keyboard.press('Enter');
		await expect(cell(page, 0, line)).toHaveText(`${first}${rest}`);
	}
	await page.keyboard.type('x');
	await page.keyboard.press('Escape');
	await expect(cell(page, 0, 4)).toHaveText('');
	await cell(page, 0, 1).dblclick();
	await page.keyboard.type('!');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.type('?');
	await page.keyboard.press('Enter');
	await expect(cell(page, 0, 1)).toHaveText('@anna?!');
});

test('puts cells into a formula by clicking and dragging', async ({ page }) => {
	await newSheet(page);
	for (const [line, amount] of ['$20', '12.50', '5'].entries()) await typeInCell(page, 0, line, amount);
	await cell(page, 1, 0).click();
	await page.keyboard.type('=A1+');
	await cell(page, 0, 1).click();
	await cell(page, 0, 2).click();
	await page.keyboard.type('*2');
	await page.keyboard.press('Enter');
	await expect(cell(page, 1, 0)).toHaveText('30');

	await page.keyboard.type('=SUM(');
	await cell(page, 0, 0).hover();
	await page.mouse.down();
	await cell(page, 0, 2).hover();
	await page.mouse.up();
	await page.keyboard.press('Enter');
	await expect(cell(page, 1, 1)).toHaveText('37.5');

	await cell(page, 1, 2).click();
	await desk(page).getByRole('textbox', { name: 'Content of B3' }).click();
	await page.keyboard.type('=');
	await cell(page, 1, 1).click();
	await page.keyboard.type('/2');
	await page.keyboard.press('Enter');
	await expect(cell(page, 1, 2)).toHaveText('18.75');
	await save(page);
	expect(JSON.parse((await files(page))['Sheet.json']).cells).toMatchObject({
		B1: { f: '=A1+A3*2' },
		B2: { f: '=SUM(A1:A3)' },
		B3: { f: '=B2/2' },
	});
});

test('moves the keyboard with the selected cell and says where it is', async ({ page }) => {
	await newSheet(page);
	await typeInCell(page, 1, 1, '$20');
	await page.keyboard.press('ArrowUp');
	const grid = desk(page).getByRole('grid', { name: 'Sheet' });
	await expect(grid.getByRole('textbox', { name: 'B2 $20' })).toBeFocused();
	await expect(grid.getByRole('gridcell', { selected: true })).toHaveCount(1);
	for (let step = 0; step < 40; step++) await page.keyboard.press('ArrowDown');
	await expect(grid.getByRole('textbox', { name: 'B42' })).toBeInViewport();
	await expect(grid.getByRole('rowheader', { name: '42', exact: true })).toBeInViewport();
});

test('reads days in the order of the browser’s region and shows the month as a word', async ({ page }) => {
	await newSheet(page);
	await typeInCell(page, 0, 0, '5/12/2026');
	await typeInCell(page, 0, 1, '12/25/26');
	await expect(cell(page, 0, 0)).toHaveText('May 12, 2026');
	await expect(cell(page, 0, 1)).toHaveText('Dec 25, 2026');
});

test.describe('for a person who writes numbers the German way', () => {
	test.use({ locale: 'de-DE' });

	test('adds up a bank list with euros and short dates', async ({ page }) => {
		await newSheet(page);
		await cell(page, 0, 0).click();
		await pasteText(page, '29.12.26\t-12,50 €\n30.12.26\t1.250,00 €\n31.12.26\t€ 3,20');
		await typeInCell(page, 1, 3, '=SUMME(B1:B3)');
		await expect(cell(page, 1, 3)).toHaveText('1.240,7');
		await expect(cell(page, 1, 1)).toHaveText('1.250,00 €');
		await expect(cell(page, 0, 0)).toHaveText('29. Dez. 2026');
		await save(page);
		expect(JSON.parse((await files(page))['Sheet.json']).cells).toMatchObject({
			A1: { v: '2026-12-29' },
			B1: { v: '-12.50 €' },
			B4: { v: 1240.7, f: '=SUM(B1:B3)' },
		});
	});

	test('builds a household budget with sums, a difference and a percentage', async ({ page }) => {
		await newSheet(page);
		const lines = [
			['Gehalt', '2.500,00'],
			['Miete', '850,50'],
			['Essen', '400'],
			['Ausgaben', '=SUM(B2;B3)'],
			['Rest', '=B1-B4'],
			['Steuer', '=B1*19%'],
			['Anteil', '=ROUND(B4/B1*100;1)'],
		];
		for (const [line, [name, amount]] of lines.entries()) {
			await typeInCell(page, 0, line, name);
			await typeInCell(page, 1, line, amount);
		}
		const shown = ['2.500,00', '850,50', '400', '1.250,5', '1.249,5', '475', '50'];
		for (const [line, text] of shown.entries()) await expect(cell(page, 1, line)).toHaveText(text);
		await save(page);
		expect(JSON.parse((await files(page))['Sheet.json']).cells).toMatchObject({
			B1: { v: '2500.00' },
			B4: { v: 1250.5, f: '=SUM(B2,B3)' },
		});

		await typeInCell(page, 2, 0, '=B1/A2');
		await expect(cell(page, 2, 0)).toHaveText('#VALUE!');
		await expect(desk(page).getByText('A2')).toBeVisible();
		await cell(page, 2, 1).click();
		await desk(page).getByRole('button', { name: 'fx Functions' }).click();
		await page.getByRole('menuitem', { name: /^=SUMME\(/ }).click();
		await page.keyboard.type('B1:B3');
		await page.keyboard.press('Enter');
		await expect(cell(page, 2, 1)).toHaveText('3.750,5');
	});
});

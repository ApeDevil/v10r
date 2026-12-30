import type { Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { expect, test } from './fixed-conditions.ts';
import {
	choose,
	connect,
	desk,
	files,
	newDocument,
	openLocalDesk,
	pretendFolderPicker,
	row,
	text,
} from './local-desk.ts';

const pack = (parts: Record<string, string>) =>
	Buffer.from(zipSync(Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, strToU8(part)]))));

const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const BUDGET = pack({
	'xl/workbook.xml': `<workbook xmlns:r="${RELATIONS}"><sheets><sheet name="Costs" sheetId="1" r:id="rId1"/><sheet name="Notes" sheetId="2" r:id="rId2"/></sheets></workbook>`,
	'xl/_rels/workbook.xml.rels':
		'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
	'xl/worksheets/sheet1.xml':
		'<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Rent</t></is></c><c r="B1"><v>900</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Food</t></is></c><c r="B2"><v>300</v></c></row><row r="3"><c r="B3"><f>SUM(B1:B2)</f><v>1200</v></c></row></sheetData></worksheet>',
	'xl/worksheets/sheet2.xml':
		'<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Remember</t></is></c></row></sheetData></worksheet>',
});

const LETTER = pack({
	'word/document.xml':
		'<w:document xmlns:w="w"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Dear Ann</w:t></w:r></w:p></w:body></w:document>',
});

const cell = (page: Page, column: number, line: number) =>
	desk(page).getByRole('grid').locator('tbody tr').nth(line).getByRole('gridcell').nth(column);

async function chooseInDocumentMenu(page: Page, menu: string, command: string) {
	await desk(page).getByRole('button', { name: 'Panel commands' }).last().click();
	await page.getByRole('menuitem', { name: menu, exact: true }).click();
	await page.getByRole('menuitem', { name: command }).click();
}

const addFiles = (page: Page, ...added: { name: string; buffer: Buffer }[]) =>
	desk(page)
		.locator('input[type=file]')
		.setInputFiles(added.map((file) => ({ ...file, mimeType: '' })));

test.setTimeout(60_000);

test.beforeEach(async ({ page }) => {
	await pretendFolderPicker(page);
	await openLocalDesk(page);
	await connect(page);
});

test('opens a workbook and a letter as copies, and writes a workbook again', async ({ page }) => {
	await addFiles(page, { name: 'Budget.xlsx', buffer: BUDGET }, { name: 'Letter.docx', buffer: LETTER });
	await expect(desk(page).getByText('Copied into the project: Budget.xlsx, Letter.docx.')).toBeVisible();
	expect((await files(page))['Letter.md'].trim()).toBe('**Dear Ann**');
	await row(page, 'Budget').click();
	await expect(cell(page, 1, 2)).toHaveText('1,200');
	await desk(page).getByRole('button', { name: 'Notes' }).click();
	await expect(cell(page, 0, 0)).toHaveText('Remember');

	const [download] = await Promise.all([
		page.waitForEvent('download'),
		chooseInDocumentMenu(page, 'File', 'Save a Copy as .xlsx'),
	]);
	expect(download.suggestedFilename()).toBe('Budget.xlsx');
});

test('formats, sorts, filters and draws a sheet, and keeps further sheets in the same file', async ({ page }) => {
	await addFiles(page, { name: 'Budget.xlsx', buffer: BUDGET });
	await expect(cell(page, 1, 0)).toHaveText('900');
	await cell(page, 1, 0).click();
	await cell(page, 1, 2).click({ modifiers: ['Shift'] });
	await desk(page).getByRole('button', { name: 'Format' }).click();
	await page.getByRole('menuitem', { name: '€1,234.50' }).click();
	await expect(cell(page, 1, 2)).toHaveText('€1,200.00');

	await cell(page, 0, 0).click();
	await cell(page, 1, 1).click({ modifiers: ['Shift'] });
	await desk(page).getByRole('button', { name: 'Format' }).click();
	await page.getByRole('menuitem', { name: 'bars' }).click();
	const drawing = desk(page).getByRole('region', { name: 'Chart of A1:B2' });
	await expect(drawing.locator('canvas')).toBeVisible();

	await cell(page, 0, 0).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Sort' }).first().click();
	await expect(cell(page, 0, 0)).toHaveText('Food');
	await cell(page, 0, 0).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Show only' }).click();
	await expect(cell(page, 0, 1)).toHaveText('');
	await cell(page, 0, 0).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Show all rows' }).click();
	await expect(cell(page, 0, 1)).toHaveText('Rent');

	await desk(page).getByRole('button', { name: 'Add a sheet' }).click();
	await cell(page, 0, 0).click();
	await page.keyboard.type('third');
	await page.keyboard.press('Enter');
	await desk(page).getByRole('button', { name: 'More for this sheet' }).click();
	await page.getByRole('menuitem', { name: 'Rename' }).click();
	await text(page, 'Name of the sheet').fill('Later');
	await page.keyboard.press('Enter');
	await desk(page).getByRole('button', { name: 'Costs' }).click();
	await expect(drawing).toBeVisible();
	await expect
		.poll(async () => JSON.parse((await files(page))['Budget.json']))
		.toMatchObject({
			format: 2,
			sheets: [
				{ name: 'Costs', chart: { kind: 'bars', range: 'A1:B2' } },
				{ name: 'Notes' },
				{ name: 'Later', cells: { A1: { v: 'third' } } },
			],
		});
});

test('writes Markdown with the tools, ticks a box in the preview, and finds and replaces', async ({ page }) => {
	await newDocument(page, 'Plan', 'Trip\nmilk');
	const note = text(page, 'Plan.md');
	await note.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(0, 0));
	await desk(page).getByRole('button', { name: 'Heading' }).click();
	await note.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(field.value.length, field.value.length));
	await desk(page).getByRole('button', { name: 'Checkbox' }).click();
	await expect(note).toHaveValue('# Trip\n- [ ] milk');
	await expect(desk(page).getByText('Words: 2')).toBeVisible();

	await desk(page).getByRole('button', { name: 'Show preview' }).click();
	const box = page.getByRole('checkbox', { name: 'milk' });
	await box.click();
	await expect(note).toHaveValue('# Trip\n- [x] milk');
	await expect(box).toBeChecked();
	await expect(box).toBeFocused();

	await desk(page).getByRole('button', { name: 'Find and replace' }).click();
	await page.getByRole('searchbox', { name: 'Find in this text' }).fill('MILK');
	await page.keyboard.press('Enter');
	await expect(desk(page).getByText('1 of 1')).toBeVisible();
	await expect(page.locator('mark')).toHaveText('milk');
	expect(
		await note.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd)),
	).toBe('milk');
	await text(page, 'Replace with').fill('bread');
	await desk(page).getByRole('button', { name: 'Replace all' }).click();
	await expect(note).toHaveValue('# Trip\n- [x] bread');
	await note.press('ControlOrMeta+z');
	await expect(note).toHaveValue('# Trip\n- [x] milk');

	await desk(page).getByRole('button', { name: 'Outline' }).click();
	await page.getByRole('menuitem', { name: 'Trip' }).click();
	await expect(note).toBeFocused();

	const [download] = await Promise.all([
		page.waitForEvent('download'),
		chooseInDocumentMenu(page, 'File', 'Save a Copy as a Web Page'),
	]);
	const saved = await (await import('node:fs/promises')).readFile(await download.path(), 'utf8');
	expect(saved).toContain('<h1>Trip</h1>');
	expect(saved).toContain("default-src 'none'");
});

test('prints the drawn text, and nothing of the Desk around it', async ({ page }) => {
	await newDocument(page, 'Plan', '# Trip\n\nBuy **milk**');
	await page.evaluate(() => {
		new MutationObserver((changes) => {
			for (const frame of changes.flatMap(({ addedNodes }) => [...addedNodes]))
				if (frame instanceof HTMLIFrameElement)
					frame.addEventListener(
						'load',
						() => {
							const paper = frame.contentWindow;
							if (paper) paper.print = () => document.body.setAttribute('data-printed', paper.document.body.innerText);
						},
						{ capture: true, once: true },
					);
		}).observe(document.body, { childList: true });
	});
	await chooseInDocumentMenu(page, 'File', 'Print or Save as PDF');
	await expect(page.locator('body')).toHaveAttribute('data-printed', /^\s*Trip\s+Buy milk\s*$/);
});

test('makes a spreadsheet of a table and leaves the table as it was', async ({ page }) => {
	await addFiles(page, { name: 'Prices.csv', buffer: Buffer.from('Name,Price\nTea,2.50\nCake,3\n') });
	await expect(cell(page, 0, 1)).toHaveText('Tea');
	await chooseInDocumentMenu(page, 'File', 'Make a Spreadsheet from This Table');
	await expect.poll(async () => Object.keys(await files(page)).sort()).toContain('Prices.json');
	expect((await files(page))['Prices.csv']).toBe('Name,Price\nTea,2.50\nCake,3\n');
	expect(JSON.parse((await files(page))['Prices.json']).cells.B3).toEqual({ v: 3 });
});

test('starts an example, and says that the Desk is a beta', async ({ page }) => {
	await desk(page).getByRole('button', { name: 'Beta' }).click();
	await expect(page.getByRole('link', { name: 'Tell us' })).toHaveAttribute('href', '/feedback');
	await page.keyboard.press('Escape');
	await desk(page).getByRole('button', { name: 'New project' }).click();
	await desk(page).getByRole('button', { name: 'Household budget' }).click();
	await expect(row(page, 'Budget').first()).toBeVisible();
});

test('refuses what it cannot read, with what helps', async ({ page }) => {
	await addFiles(
		page,
		{ name: 'broken.xlsx', buffer: Buffer.from('nothing') },
		{ name: 'old.xls', buffer: Buffer.from('x') },
	);
	const message = desk(page).getByRole('alert');
	await expect(message).toContainText('Not added: damaged files (1), spreadsheet files (1).');
	expect(Object.keys(await files(page))).toEqual(['Untitled.md']);
	await choose(page, 'Secret diary', 'New spreadsheet');
	await expect(desk(page).getByRole('grid')).toBeVisible();
});

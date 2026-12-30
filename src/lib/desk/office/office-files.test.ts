import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cellNotation } from '../cell-notation.ts';
import { readCsvGrid } from '../csv-grid.ts';
import { emptySheet, readSheets } from '../sheet-file.ts';
import { sheetOfTable } from '../table-sheet.ts';
import { copyOfficeFiles } from './copy-office-files.ts';
import { readDocx } from './read-docx.ts';
import { readXlsx } from './read-xlsx.ts';
import { OfficeFileError } from './unpack-office-file.ts';
import { workbookNames, writeXlsx } from './write-xlsx.ts';

const pack = (parts: Record<string, string>) =>
	zipSync(Object.fromEntries(Object.entries(parts).map(([name, text]) => [name, strToU8(text)])));

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

const RELATIONS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** One sheet as Excel writes it, with these rows. */
const workbook = (rows: string, name = 'Budget') =>
	pack({
		'xl/workbook.xml': `<workbook ${R}><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
		'xl/_rels/workbook.xml.rels': `<Relationships ${RELATIONS}><Relationship Id="rId1" Type="t" Target="worksheets/sheet1.xml"/></Relationships>`,
		'xl/sharedStrings.xml':
			'<sst><si><t>Rent &amp; heat</t></si><si><r><t>two </t></r><r><t>parts</t></r></si><si><t>=not a formula</t></si></sst>',
		'xl/styles.xml':
			'<styleSheet><numFmts><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts><fonts><font/><font><b/></font></fonts><cellXfs><xf numFmtId="0" fontId="0"/><xf numFmtId="14" fontId="0"/><xf numFmtId="164" fontId="1"/><xf numFmtId="10" fontId="0"/></cellXfs></styleSheet>',
		'xl/worksheets/sheet1.xml': `<worksheet><sheetViews><sheetView><pane ySplit="1" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="20"/></cols><sheetData>${rows}</sheetData></worksheet>`,
	});

const letter = (body: string, more: Record<string, string> = {}) =>
	pack({ 'word/document.xml': `<w:document xmlns:w="w" ${R}><w:body>${body}</w:body></w:document>`, ...more });

const paragraph = (words: string, settings = '') =>
	`<w:p>${settings && `<w:pPr>${settings}</w:pPr>`}<w:r><w:t xml:space="preserve">${words}</w:t></w:r></w:p>`;

function problemOf(read: () => unknown) {
	try {
		read();
	} catch (error) {
		return error instanceof OfficeFileError ? error.problem : error;
	}
}

describe('an Excel workbook', () => {
	it('keeps texts, days, formats, formulas, widths and the fixed row', () => {
		const { sheets, formulasLost } = readXlsx(
			workbook(
				`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
				<row r="2"><c r="A2" s="1"><v>46022</v></c><c r="B2" s="2"><v>12.5</v></c><c r="C2" s="3"><v>0.25</v></c></row>
				<row r="3"><c r="B3"><f>SUM(B2:B2)</f><v>12.5</v></c><c r="C3"><f>XLOOKUP(1,A1:A2,B1:B2)</f><v>7</v></c></row>`,
			),
		);
		expect(formulasLost).toBe(1);
		const [{ name, grid }] = sheets;
		expect(name).toBe('Budget');
		expect(grid.fixesFirstRow).toBe(true);
		expect(grid.columnWidths).toEqual({ 0: 145 });
		expect(grid.cells).toMatchObject({
			A1: { v: 'Rent & heat' },
			B1: { v: 'two parts' },
			C1: { v: "'=not a formula" },
			A2: { v: '2025-12-31' },
			B2: { v: 12.5, t: expect.stringContaining('EUR') },
			B3: { f: '=SUM(B2:B2)' },
			C3: { v: 7 },
		});
		expect(grid.cells.B2.t).toContain('bold');
	});

	it('comes back from a written copy as it was', async () => {
		const grid = emptySheet()
			.with({
				kind: 'cells',
				edits: [
					{ col: 0, row: 0, raw: 'Name <&> "x"', look: 'bold' },
					{ col: 1, row: 1, raw: '1234.5', look: 'currency:EUR decimals:2' },
					{ col: 1, row: 2, raw: '=SUM(B2:B2)*2' },
					{ col: 2, row: 1, raw: '2026-12-30' },
					{ col: 2, row: 2, raw: "'=text" },
				],
			})
			.with({ kind: 'width', col: 0, width: 201 })
			.with({ kind: 'first-row', fixed: true });
		const { sheets } = readXlsx(
			await bytesOf(
				writeXlsx(
					[
						{ name: 'A', grid },
						{ name: 'B', grid: emptySheet() },
					],
					'Sheet 1',
				),
			),
		);
		expect(sheets.map(({ name }) => name)).toEqual(['A', 'B']);
		expect(sheets[0].grid.toText()).toBe(grid.toText());
	});

	it('gets sheet names that Excel accepts', () => {
		expect(workbookNames(['', 'a/b:c', 'A?B*C', 'x'.repeat(40)], 'Sheet 1')).toSatisfy((names: string[]) =>
			names.every((name) => name.length > 0 && name.length <= 31 && !/[\\/?*[\]:]/.test(name)),
		);
		const twice = workbookNames(['Plan', 'plan'], 'Sheet 1').map((name) => name.toLowerCase());
		expect(new Set(twice).size).toBe(2);
	});

	it('is refused when it does not fit, is damaged or has a password', () => {
		expect(problemOf(() => readXlsx(workbook('<row r="1"><c r="AB1"><v>1</v></c></row>')))).toBe('too-large');
		expect(problemOf(() => readXlsx(strToU8('PK no zip')))).toBe('damaged');
		expect(problemOf(() => readXlsx(pack({ 'a.txt': 'x' })))).toBe('damaged');
		const encrypted = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
		expect(problemOf(() => readXlsx(encrypted))).toBe('protected');
	});

	it('that unpacks to far more than a person wrote is refused before it is unpacked', () => {
		const bomb = zipSync({ 'xl/workbook.xml': new Uint8Array(61_000_000) });
		expect(bomb.length).toBeLessThan(1_000_000);
		expect(problemOf(() => readXlsx(bomb))).toBe('too-large');
	});
});

describe('a Word document', () => {
	it('becomes Markdown with its headings, marks, links, lists and tables', () => {
		const { markdown, picturesLost } = readDocx(
			letter(
				[
					paragraph('Plan', '<w:pStyle w:val="Heading1"/>'),
					'<w:p><w:r><w:t xml:space="preserve">Call </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>Ann</w:t></w:r><w:r><w:t xml:space="preserve"> or </w:t></w:r><w:hyperlink r:id="rId9"><w:r><w:t>write</w:t></w:r></w:hyperlink></w:p>',
					paragraph('milk', '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'),
					'<w:tbl><w:tr><w:tc><w:p><w:r><w:t>a|b</w:t></w:r></w:p></w:tc><w:tc><w:p/></w:tc></w:tr></w:tbl>',
					paragraph('# no *marks*'),
					'<w:p><w:r><w:drawing/></w:r></w:p>',
				].join(''),
				{
					'word/styles.xml':
						'<w:styles xmlns:w="w"><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>',
					'word/numbering.xml':
						'<w:numbering xmlns:w="w"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>',
					'word/_rels/document.xml.rels': `<Relationships ${RELATIONS}><Relationship Id="rId9" Type="t" Target="https://a.example/x" TargetMode="External"/></Relationships>`,
				},
			),
		);
		expect(picturesLost).toBe(1);
		expect(markdown).toContain('# Plan\n');
		expect(markdown).toContain('Call **Ann** or [write](https://a.example/x)');
		expect(markdown).toContain('- milk');
		expect(markdown).toContain('| a\\|b |');
		expect(markdown).toContain('\\# no \\*marks\\*');
	});
});

describe('office files among others', () => {
	const file = (path: string, content: Uint8Array | string) => ({ file: new File([content as BlobPart], path), path });

	it('are replaced by documents in the same place, or named as refused', async () => {
		const copies = await copyOfficeFiles([
			file('In/a.md', 'x'),
			file('In/Budget.XLSX', workbook('<row r="1"><c r="A1"><v>5</v></c></row>', 'Sheet1')),
			file('Letter.docx', letter(paragraph('Dear Ann'))),
			file('bad.docx', 'nothing'),
		]);
		expect(copies.files.map(({ path }) => path)).toEqual(['In/a.md', 'In/Budget.json', 'Letter.md']);
		expect(copies).toMatchObject({
			names: ['Budget.XLSX', 'Letter.docx'],
			refused: [{ name: 'bad.docx', reason: 'damaged' }],
		});
		const [, budget, dear] = await Promise.all(copies.files.map((copied) => copied.file.text()));
		expect(readSheets(JSON.parse(budget))?.[0].grid.cells).toEqual({ A1: { v: 5 } });
		expect(dear.trim()).toBe('Dear Ann');
	});
});

describe('a table as a spreadsheet', () => {
	it('gets numbers and days in the reader’s form, and no formulas', () => {
		const table = readCsvGrid('Name;Sum;Code\nAnn;1.234,50;007\n=1+1;12,5 %;30.12.2026\n');
		if (typeof table === 'string') throw new Error(table);
		expect(sheetOfTable(table, cellNotation('de')).cells).toMatchObject({
			B2: { v: '1234.50' },
			C2: { v: '007' },
			A3: { v: "'=1+1" },
			B3: { v: '12.5%' },
			C3: { v: '2026-12-30' },
		});
	});
});

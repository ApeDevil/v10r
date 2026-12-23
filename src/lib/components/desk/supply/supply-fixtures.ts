import type { SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';

export const SHEET_FIXTURE: SpreadsheetCells = {
	A1: { v: 'Item' },
	B1: { v: 'Planned' },
	C1: { v: 'Spent' },
	A2: { v: 'Hosting' },
	B2: { v: 0 },
	C2: { v: 0 },
	A3: { v: 'Domain' },
	B3: { v: 12 },
	C3: { v: 12 },
	A4: { v: 'Fonts' },
	B4: { v: 30 },
	C4: { v: 18 },
	A5: { v: 'Icons' },
	B5: { v: 20 },
	C5: { v: 20 },
};

export const DOCUMENT_FIXTURE = `# Release notes

The budget sheet tracks **planned** and **spent** amounts.

- Hosting stays on included capacity
- Fonts are self-hosted
`;

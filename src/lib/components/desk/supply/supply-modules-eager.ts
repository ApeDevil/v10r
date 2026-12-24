import ColumnSummaryTool from './ColumnSummaryTool.svelte';
import DocumentPanel from './DocumentPanel.svelte';
import NotesPreview from './NotesPreview.svelte';
import SheetPanel from './SheetPanel.svelte';
import { SUPPLY_PANELS, SUPPLY_TOOLS } from './supply-catalog.ts';
import type { SupplyModules } from './supply-panel.ts';

export const EAGER_MODULES: SupplyModules = {
	panels: {
		sheet: { code: SUPPLY_PANELS.sheet.code, evaluatedAtStartup: true, load: () => Promise.resolve(SheetPanel) },
		document: {
			code: SUPPLY_PANELS.document.code,
			evaluatedAtStartup: true,
			load: () => Promise.resolve(DocumentPanel),
		},
	},
	tools: {
		'column-summary': {
			code: SUPPLY_TOOLS['column-summary'].code,
			evaluatedAtStartup: true,
			load: () => Promise.resolve(ColumnSummaryTool),
		},
	},
	parts: {
		'notes-preview': {
			code: 'code:notes-preview',
			evaluatedAtStartup: true,
			load: () => Promise.resolve(NotesPreview),
			held: NotesPreview,
		},
	},
};

import DocumentPanel from './DocumentPanel.svelte';
import { SUPPLY_PANELS, SUPPLY_TOOLS } from './supply-catalog.ts';
import type { SupplyModules } from './supply-panel.ts';

export const ADAPTIVE_MODULES: SupplyModules = {
	panels: {
		sheet: {
			code: SUPPLY_PANELS.sheet.code,
			evaluatedAtStartup: false,
			load: () => import('./SheetPanel.svelte').then((m) => m.default),
		},
		document: {
			code: SUPPLY_PANELS.document.code,
			evaluatedAtStartup: true,
			load: () => Promise.resolve(DocumentPanel),
		},
	},
	tools: {
		'column-summary': {
			code: SUPPLY_TOOLS['column-summary'].code,
			evaluatedAtStartup: false,
			load: () => import('./ColumnSummaryTool.svelte').then((m) => m.default),
		},
	},
	parts: {
		'notes-preview': {
			code: 'code:notes-preview',
			evaluatedAtStartup: false,
			load: () => import('./NotesPreview.svelte').then((m) => m.default),
		},
	},
};

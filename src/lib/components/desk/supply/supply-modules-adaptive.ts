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
			evaluatedAtStartup: false,
			load: () => import('./DocumentPanel.svelte').then((m) => m.default),
		},
	},
	tools: {
		'column-summary': {
			code: SUPPLY_TOOLS['column-summary'].code,
			evaluatedAtStartup: false,
			load: () => import('./ColumnSummaryTool.svelte').then((m) => m.default),
		},
	},
};

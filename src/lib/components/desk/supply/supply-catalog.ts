import type { ActivityBarItem, LayoutNode, PanelDefinition } from '#lib/desk/layout.types.ts';

export type SupplyPanelType = 'sheet' | 'document';

export interface SupplyCommand {
	id: string;
	menu: string;
	label: string;
	icon: string;
	opensTool?: SupplyToolName;
}

export type SupplyToolName = 'column-summary';

export interface SupplyPanelEntry {
	definition: PanelDefinition;
	code: string;
	dependencies: readonly string[];
	loadedInside?: readonly string[];
	commands: readonly SupplyCommand[];
}

export interface SupplyToolEntry {
	name: SupplyToolName;
	label: string;
	panel: SupplyPanelType;
	code: string;
	dependencies: readonly string[];
}

export const SUPPLY_TOOLS: Record<SupplyToolName, SupplyToolEntry> = {
	'column-summary': {
		name: 'column-summary',
		label: 'Column summary',
		panel: 'sheet',
		code: 'code:column-summary-tool',
		dependencies: ['code:formula-engine'],
	},
};

export const SUPPLY_PANELS: Record<SupplyPanelType, SupplyPanelEntry> = {
	sheet: {
		definition: { id: 'sheet', type: 'sheet', label: 'Budget sheet', icon: 'i-lucide-sheet', closable: true },
		code: 'code:sheet-panel',
		dependencies: ['code:spreadsheet-grid', 'code:formula-engine'],
		commands: [
			{
				id: 'open-column-summary',
				menu: 'Tools',
				label: SUPPLY_TOOLS['column-summary'].label,
				icon: 'i-lucide-sheet',
				opensTool: 'column-summary',
			},
		],
	},
	document: {
		definition: { id: 'document', type: 'document', label: 'Notes', icon: 'i-lucide-file-text', closable: true },
		code: 'code:document-panel',
		dependencies: ['code:markdown-renderer'],
		loadedInside: ['code:notes-preview'],
		commands: [{ id: 'toggle-preview', menu: 'View', label: 'Toggle preview', icon: 'i-lucide-eye' }],
	},
};

export const SUPPLY_PANEL_TYPES = Object.keys(SUPPLY_PANELS) as SupplyPanelType[];

export const SUPPLY_PANEL_DEFINITIONS: Record<string, PanelDefinition> = Object.fromEntries(
	SUPPLY_PANEL_TYPES.map((type) => [type, SUPPLY_PANELS[type].definition]),
);

export const SUPPLY_ACTIVITY_BAR_ITEMS: ActivityBarItem[] = SUPPLY_PANEL_TYPES.map((type) => ({
	panelType: type,
	icon: SUPPLY_PANELS[type].definition.icon ?? '',
	label: SUPPLY_PANELS[type].definition.label,
}));

export const SUPPLY_INITIAL_ROOT: LayoutNode = { type: 'leaf', id: 'supply-main', tabs: [], activeTab: '' };

export function supplyPanelType(panelId: string): SupplyPanelType | undefined {
	return SUPPLY_PANEL_TYPES.find((type) => panelId === type || panelId.startsWith(`${type}-`));
}

export function panelUnitId(type: SupplyPanelType, panelId: string): string {
	return `panel:${type}:${panelId}`;
}

export function toolUnitId(name: SupplyToolName, panelId: string): string {
	return `tool:${name}:${panelId}`;
}

import type { ActivityBarItem, LayoutNode, PanelDefinition } from '#lib/desk/layout.types.ts';
import * as m from '#lib/paraglide/messages.js';

export const GUEST_DESK_NAMESPACE = 'desk-guest';
export const GUEST_LAYOUT_KEY = `${GUEST_DESK_NAMESPACE}:layout`;
export const GUEST_NOTES_KEY = `${GUEST_DESK_NAMESPACE}:notes`;
export const GUEST_SHEET_KEY = `${GUEST_DESK_NAMESPACE}:sheet`;

export type GuestPanelType = 'notes' | 'sheet' | 'assistant';

export const GUEST_PANEL_TYPES: readonly GuestPanelType[] = ['notes', 'sheet', 'assistant'];

const PANEL_ICONS: Record<GuestPanelType, string> = {
	notes: 'i-lucide-file-text',
	sheet: 'i-lucide-sheet',
	assistant: 'i-lucide-message-circle',
};

const PANEL_LABELS: Record<GuestPanelType, () => string> = {
	notes: m.showcase_desk_guest_panel_notes,
	sheet: m.showcase_desk_guest_panel_sheet,
	assistant: m.showcase_desk_guest_panel_assistant,
};

export function guestPanelLabel(type: GuestPanelType): string {
	return PANEL_LABELS[type]();
}

export function guestPanelDefinitions(): Record<string, PanelDefinition> {
	return Object.fromEntries(
		GUEST_PANEL_TYPES.map((type) => [
			type,
			{ id: type, type, label: guestPanelLabel(type), icon: PANEL_ICONS[type], closable: true },
		]),
	);
}

export function guestActivityBarItems(): ActivityBarItem[] {
	return GUEST_PANEL_TYPES.map((type) => ({ panelType: type, icon: PANEL_ICONS[type], label: guestPanelLabel(type) }));
}

export function guestPanelType(panelId: string): GuestPanelType | undefined {
	return GUEST_PANEL_TYPES.find((type) => panelId === type || panelId.startsWith(`${type}-`));
}

export type GuestLayoutName = 'writing' | 'data' | 'support';

export const GUEST_LAYOUT_NAMES: readonly GuestLayoutName[] = ['writing', 'data', 'support'];

export const GUEST_LAYOUT_LABELS: Record<GuestLayoutName, () => string> = {
	writing: m.showcase_desk_guest_layout_writing,
	data: m.showcase_desk_guest_layout_data,
	support: m.showcase_desk_guest_layout_support,
};

function pair(id: string, main: GuestPanelType[], side: GuestPanelType[], sizes: [number, number]): LayoutNode {
	return {
		type: 'split',
		id,
		direction: 'horizontal',
		sizes,
		children: [
			{ type: 'leaf', id: `${id}-main`, tabs: main, activeTab: main[0] },
			{ type: 'leaf', id: `${id}-side`, tabs: side, activeTab: side[0] },
		],
	};
}

export const GUEST_LAYOUTS: Record<GuestLayoutName, LayoutNode> = {
	writing: pair('guest-writing', ['notes'], ['assistant', 'sheet'], [62, 38]),
	data: pair('guest-data', ['sheet'], ['notes', 'assistant'], [62, 38]),
	support: pair('guest-support', ['assistant'], ['notes', 'sheet'], [55, 45]),
};

export function clearGuestDesk(storage: Storage): void {
	const keys: string[] = [];
	for (let index = 0; index < storage.length; index++) {
		const key = storage.key(index);
		if (key?.startsWith(GUEST_DESK_NAMESPACE)) keys.push(key);
	}
	for (const key of keys) storage.removeItem(key);
}

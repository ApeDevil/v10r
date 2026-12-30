/**
 * CONTEXT MENU ITEMS — Capability-driven menu builder for Explorer tree nodes.
 *
 * Groups: Open → AI Context → Edit → Type-specific → Create → Destructive.
 * Items only appear if the node's capabilities include the matching action.
 * Empty groups are omitted.
 *
 * A tree key (F2, M) is declared ON its item, so the right-click projection can
 * show it and ExplorerTree's keydown reads the same declaration (`treeKeyOf`) —
 * one place to change a key, nothing to keep in sync.
 */
import * as m from '#lib/paraglide/messages.js';
import type { ExplorerNode, NodeCapability } from './node';

export interface MenuItemDef {
	type: 'item';
	label: string;
	icon: string;
	action: string;
	/** Tree key that runs this action on the focused node (shown on the pointer projection). */
	shortcut?: string;
	destructive?: boolean;
}

export interface MenuSeparatorDef {
	type: 'separator';
}

export type MenuEntry = MenuItemDef | MenuSeparatorDef;

export interface ContextMenuCallbacks {
	onOpen?: (node: ExplorerNode) => void;
	onOpenNewPanel?: (node: ExplorerNode) => void;
	onRename?: (node: ExplorerNode) => void;
	onDuplicate?: (node: ExplorerNode) => void;
	onDelete?: (node: ExplorerNode) => void;
	onToggleAiContext?: (node: ExplorerNode) => void;
	onExportMarkdown?: (node: ExplorerNode) => void;
	onInsertIntoDocument?: (node: ExplorerNode) => void;
	onCopyUrl?: (node: ExplorerNode) => void;
	onNewFolder?: (node: ExplorerNode) => void;
	onNewSpreadsheet?: (node: ExplorerNode) => void;
	onNewTable?: (node: ExplorerNode) => void;
	onNewRecord?: (node: ExplorerNode) => void;
	onNewPost?: (node: ExplorerNode) => void;
	onNewDocument?: (node: ExplorerNode) => void;
	onNewTextFile?: (node: ExplorerNode) => void;
	onAdopt?: (node: ExplorerNode) => void;
	onEarlierVersions?: (node: ExplorerNode) => void;
	onForget?: (node: ExplorerNode) => void;
	onRemoveProject?: (node: ExplorerNode) => void;
	/** Open the "Move to…" dialog for a node. */
	onMoveRequest?: (node: ExplorerNode) => void;
	/** Commit a move (drag-drop or dialog confirm). */
	onMove?: (nodeId: string, newParentId: string | null) => void;
}

type CapabilityItemDef = {
	capability: string;
	label: (node: ExplorerNode) => string;
	icon: string | ((node: ExplorerNode) => string);
	action: string;
	shortcut?: string;
	destructive?: boolean;
};

const GROUPS: CapabilityItemDef[][] = [
	[
		{
			capability: 'open',
			label: () => m.desk_explorer_open(),
			icon: 'i-lucide-square-arrow-out-up-right',
			action: 'open',
		},
		{
			capability: 'open-new-panel',
			label: () => m.desk_explorer_open_new_panel(),
			icon: 'i-lucide-panels-top-left',
			action: 'openNewPanel',
		},
	],
	[
		{
			capability: 'ai-context',
			label: (node) => (node.aiContext ? m.desk_explorer_unpin() : m.desk_explorer_pin()),
			icon: (node) => (node.aiContext ? 'i-lucide-pin-off' : 'i-lucide-pin'),
			action: 'toggleAiContext',
		},
	],
	[
		{
			capability: 'rename',
			label: () => m.desk_explorer_rename(),
			icon: 'i-lucide-pencil',
			action: 'rename',
			shortcut: 'F2',
		},
		{
			capability: 'move',
			label: () => m.desk_explorer_move_to(),
			icon: 'i-lucide-folder-input',
			action: 'moveRequest',
			shortcut: 'M',
		},
		{ capability: 'duplicate', label: () => m.desk_explorer_duplicate(), icon: 'i-lucide-copy', action: 'duplicate' },
		{
			capability: 'earlier-versions',
			label: () => m.desk_explorer_earlier_versions(),
			icon: 'i-lucide-history',
			action: 'earlierVersions',
		},
	],
	[
		{ capability: 'adopt', label: () => m.desk_explorer_adopt(), icon: 'i-lucide-plus', action: 'adopt' },
		{
			capability: 'adopt-renamed',
			label: () => m.desk_explorer_adopt_renamed(),
			icon: 'i-lucide-plus',
			action: 'adopt',
		},
		{
			capability: 'export-markdown',
			label: () => m.desk_explorer_export_markdown(),
			icon: 'i-lucide-download',
			action: 'exportMarkdown',
		},
		{
			capability: 'insert-into-document',
			label: () => m.desk_explorer_insert(),
			icon: 'i-lucide-image-plus',
			action: 'insertIntoDocument',
		},
		{ capability: 'copy-url', label: () => m.desk_explorer_copy_url(), icon: 'i-lucide-link', action: 'copyUrl' },
	],
	// Group 5: Create (folder nodes only) — every create capability a folder
	// declares has a row here, so the folder itself is the context the new item lands in.
	[
		{
			capability: 'new-document',
			label: () => m.desk_explorer_new_document(),
			icon: 'i-lucide-plus',
			action: 'newDocument',
		},
		{
			capability: 'new-text-file',
			label: () => m.desk_explorer_new_text_file(),
			icon: 'i-lucide-file-text',
			action: 'newTextFile',
		},
		{
			capability: 'new-folder',
			label: () => m.desk_explorer_new_folder(),
			icon: 'i-lucide-folder-plus',
			action: 'newFolder',
		},
		{
			capability: 'new-spreadsheet',
			label: () => m.desk_explorer_new_spreadsheet(),
			icon: 'i-lucide-sheet',
			action: 'newSpreadsheet',
		},
		{ capability: 'new-table', label: () => m.desk_explorer_new_table(), icon: 'i-lucide-table', action: 'newTable' },
		{
			capability: 'new-record',
			label: () => m.desk_explorer_new_record(),
			icon: 'i-lucide-list-tree',
			action: 'newRecord',
		},
		{ capability: 'new-post', label: () => m.desk_explorer_new_post(), icon: 'i-lucide-plus', action: 'newPost' },
	],
	[
		{
			capability: 'remove-project',
			label: () => m.desk_explorer_remove_project(),
			icon: 'i-lucide-trash-2',
			action: 'removeProject',
		},
		{
			capability: 'forget',
			label: () => m.desk_explorer_forget(),
			icon: 'i-lucide-x',
			action: 'forget',
			destructive: true,
		},
		{
			capability: 'delete',
			label: () => m.desk_explorer_delete(),
			icon: 'i-lucide-trash-2',
			action: 'delete',
			destructive: true,
		},
	],
];

export function buildContextMenuItems(node: ExplorerNode): MenuEntry[] {
	const items: MenuEntry[] = [];
	let lastGroupHadItems = false;

	for (const group of GROUPS) {
		const groupItems: MenuItemDef[] = [];
		for (const def of group) {
			if (!node.capabilities.has(def.capability as NodeCapability)) continue;
			groupItems.push({
				type: 'item',
				label: def.label(node),
				icon: typeof def.icon === 'function' ? def.icon(node) : def.icon,
				action: def.action,
				shortcut: def.shortcut,
				destructive: def.destructive,
			});
		}
		if (groupItems.length > 0) {
			if (lastGroupHadItems) items.push({ type: 'separator' });
			items.push(...groupItems);
			lastGroupHadItems = true;
		}
	}

	return items;
}

/** The tree key declared for `action` (e.g. `treeKeyOf('rename') === 'F2'`), or null. */
export function treeKeyOf(action: string): string | null {
	for (const group of GROUPS) {
		for (const def of group) {
			if (def.action === action) return def.shortcut ?? null;
		}
	}
	return null;
}

export function dispatchMenuAction(action: string, node: ExplorerNode, callbacks: ContextMenuCallbacks): void {
	const map: Record<string, keyof ContextMenuCallbacks> = {
		open: 'onOpen',
		openNewPanel: 'onOpenNewPanel',
		rename: 'onRename',
		duplicate: 'onDuplicate',
		delete: 'onDelete',
		toggleAiContext: 'onToggleAiContext',
		exportMarkdown: 'onExportMarkdown',
		insertIntoDocument: 'onInsertIntoDocument',
		copyUrl: 'onCopyUrl',
		newFolder: 'onNewFolder',
		newSpreadsheet: 'onNewSpreadsheet',
		newTable: 'onNewTable',
		newRecord: 'onNewRecord',
		newPost: 'onNewPost',
		newDocument: 'onNewDocument',
		newTextFile: 'onNewTextFile',
		adopt: 'onAdopt',
		earlierVersions: 'onEarlierVersions',
		forget: 'onForget',
		removeProject: 'onRemoveProject',
		moveRequest: 'onMoveRequest',
	};
	const key = map[action];
	if (key) (callbacks[key] as (n: ExplorerNode) => void)?.(node);
}

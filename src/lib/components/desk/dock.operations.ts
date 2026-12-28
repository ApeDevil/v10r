/**
 * Pure functions for dock layout tree operations.
 * All mutations produce new trees (immutable replacement).
 */

import type { DropZone, LayoutNode, LeafNode, PanelDefinition, SplitNode } from '#lib/desk/layout.types.ts';

let counter = 0;

export function generateId(prefix: string): string {
	return `${prefix}-${Date.now()}-${counter++}`;
}

export function findNode(root: LayoutNode, id: string): LayoutNode | null {
	if (root.id === id) return root;
	if (root.type === 'split') {
		return findNode(root.children[0], id) ?? findNode(root.children[1], id);
	}
	return null;
}

export function findLeafWithPanel(root: LayoutNode, panelId: string): LeafNode | null {
	if (root.type === 'leaf') {
		return root.tabs.includes(panelId) ? root : null;
	}
	return findLeafWithPanel(root.children[0], panelId) ?? findLeafWithPanel(root.children[1], panelId);
}

/**
 * Replace a node in the tree by ID.
 * Returns null if the replacement is null and the target is root (empty tree).
 */
export function replaceNode(root: LayoutNode, targetId: string, replacement: LayoutNode | null): LayoutNode | null {
	if (root.id === targetId) return replacement;
	if (root.type === 'leaf') return root;

	const left = root.children[0].id === targetId ? replacement : replaceNode(root.children[0], targetId, replacement);
	const right = root.children[1].id === targetId ? replacement : replaceNode(root.children[1], targetId, replacement);

	if (left === null) return right;
	if (right === null) return left;

	return {
		...root,
		children: [left, right],
	};
}

/** Remove a panel from a leaf, returning updated leaf or null if empty */
export function removePanelFromLeaf(leaf: LeafNode, panelId: string): LeafNode | null {
	const tabs = leaf.tabs.filter((t) => t !== panelId);
	if (tabs.length === 0) return null;
	const activeTab = leaf.activeTab === panelId ? tabs[0] : leaf.activeTab;
	return { ...leaf, tabs, activeTab };
}

export function addPanelToLeaf(leaf: LeafNode, panelId: string): LeafNode {
	if (leaf.tabs.includes(panelId)) {
		return { ...leaf, activeTab: panelId };
	}
	return {
		...leaf,
		tabs: [...leaf.tabs, panelId],
		activeTab: panelId,
	};
}

/** Create a new split by wrapping an existing leaf with a new leaf */
export function splitLeaf(existingLeaf: LeafNode, newPanelId: string, zone: Exclude<DropZone, 'center'>): SplitNode {
	const newLeaf: LeafNode = {
		type: 'leaf',
		id: generateId('leaf'),
		tabs: [newPanelId],
		activeTab: newPanelId,
	};

	const direction: 'horizontal' | 'vertical' = zone === 'left' || zone === 'right' ? 'horizontal' : 'vertical';

	const first = zone === 'left' || zone === 'top' ? newLeaf : existingLeaf;
	const second = zone === 'left' || zone === 'top' ? existingLeaf : newLeaf;

	return {
		type: 'split',
		id: generateId('split'),
		direction,
		children: [first, second],
		sizes: [50, 50],
	};
}

export function getDepth(node: LayoutNode): number {
	if (node.type === 'leaf') return 0;
	return 1 + Math.max(getDepth(node.children[0]), getDepth(node.children[1]));
}

export function resolveDropZone(
	rect: { left: number; top: number; width: number; height: number },
	clientX: number,
	clientY: number,
): DropZone {
	const relX = (clientX - rect.left) / rect.width;
	const relY = (clientY - rect.top) / rect.height;

	const edgeThreshold = 0.2;

	if (relY < edgeThreshold) return 'top';
	if (relY > 1 - edgeThreshold) return 'bottom';
	if (relX < edgeThreshold) return 'left';
	if (relX > 1 - edgeThreshold) return 'right';
	return 'center';
}

export function collectLeaves(node: LayoutNode): LeafNode[] {
	if (node.type === 'leaf') return [node];
	return [...collectLeaves(node.children[0]), ...collectLeaves(node.children[1])];
}

/** Collapse empty leaves from the tree, promoting siblings. Returns null if entire tree is empty. */
export function collapseEmptyLeaves(node: LayoutNode): LayoutNode | null {
	if (node.type === 'leaf') {
		return node.tabs.length === 0 ? null : node;
	}
	const left = collapseEmptyLeaves(node.children[0]);
	const right = collapseEmptyLeaves(node.children[1]);
	if (left === null && right === null) return null;
	if (left === null) return right;
	if (right === null) return left;
	return { ...node, children: [left, right] };
}

export function hasPanelType(root: LayoutNode, panelType: string, panels: Record<string, PanelDefinition>): boolean {
	const leaves = collectLeaves(root);
	return leaves.some((leaf) => leaf.tabs.some((tabId) => panels[tabId]?.type === panelType));
}

/** All open panel IDs in layout order (left→right, top→bottom). */
export function collectPanelIds(root: LayoutNode): string[] {
	return collectLeaves(root).flatMap((leaf) => leaf.tabs);
}

/**
 * Next instance of a panel type after `currentId`, wrapping around.
 * Powers the mobile bar: tapping a type with several open instances
 * (e.g. two editors) cycles through them in layout order.
 */
export function nextPanelOfType(
	root: LayoutNode,
	panels: Record<string, PanelDefinition>,
	panelType: string,
	currentId: string | null,
): string | null {
	const ids = collectPanelIds(root).filter((id) => panels[id]?.type === panelType);
	if (ids.length === 0) return null;
	const currentIndex = currentId ? ids.indexOf(currentId) : -1;
	return ids[(currentIndex + 1) % ids.length];
}

/** The same layout without the panels of these types, open or closed. */
export function withoutPanelTypes(
	root: LayoutNode,
	panels: Record<string, PanelDefinition>,
	types: readonly string[],
): { root: LayoutNode; panels: Record<string, PanelDefinition> } {
	const kept = Object.fromEntries(Object.entries(panels).filter(([, panel]) => !types.includes(panel.type)));
	const strip = (node: LayoutNode): LayoutNode => {
		if (node.type === 'split') return { ...node, children: [strip(node.children[0]), strip(node.children[1])] };
		const tabs = node.tabs.filter((id) => Object.hasOwn(kept, id));
		return { ...node, tabs, activeTab: tabs.includes(node.activeTab) ? node.activeTab : (tabs[0] ?? '') };
	};
	const stripped = strip(root);
	const empty: LeafNode = { type: 'leaf', id: 'empty', tabs: [], activeTab: '' };
	return { root: collapseEmptyLeaves(stripped) ?? empty, panels: kept };
}

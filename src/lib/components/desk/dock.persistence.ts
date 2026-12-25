/**
 * Dock layout persistence via localStorage.
 * Validates structure on load, prunes invalid panel references.
 */

import type {
	ActivityBarPosition,
	DockLayoutState,
	LayoutNode,
	LeafNode,
	PanelDefinition,
} from '#lib/desk/layout.types.ts';
import { browser } from '$app/env';

export const DOCK_LAYOUT_KEY = 'dock-layout';
const CURRENT_VERSION = 1;

export function saveDockState(
	root: LayoutNode,
	panels: Record<string, PanelDefinition>,
	storageKey = DOCK_LAYOUT_KEY,
	activityBarPosition?: ActivityBarPosition,
	focusedLeafId?: string,
): void {
	if (!browser) return;
	try {
		const state: DockLayoutState = { version: CURRENT_VERSION, root, panels, activityBarPosition, focusedLeafId };
		localStorage.setItem(storageKey, JSON.stringify(state));
	} catch {
		// Silently fail (e.g., storage full)
	}
}

/** Load dock state from localStorage, returns null if invalid */
export function loadDockState(storageKey = DOCK_LAYOUT_KEY): DockLayoutState | null {
	if (!browser) return null;
	try {
		const raw = localStorage.getItem(storageKey);
		if (!raw) return null;

		const state = JSON.parse(raw) as DockLayoutState;
		if (!state || state.version !== CURRENT_VERSION) return null;
		if (!isLayoutNode(state.root)) return null;

		pruneInvalidTabs(state.root, state.panels);

		return state;
	} catch {
		return null;
	}
}

/** Whether stored JSON is a split tree the dock can render. */
export function isLayoutNode(node: unknown): node is LayoutNode {
	if (!node || typeof node !== 'object') return false;
	const n = node as Record<string, unknown>;

	if (n.type === 'leaf') {
		return typeof n.id === 'string' && Array.isArray(n.tabs) && typeof n.activeTab === 'string';
	}

	if (n.type === 'split') {
		return (
			typeof n.id === 'string' &&
			(n.direction === 'horizontal' || n.direction === 'vertical') &&
			Array.isArray(n.children) &&
			n.children.length === 2 &&
			Array.isArray(n.sizes) &&
			n.sizes.length === 2 &&
			n.sizes.every(Number.isFinite) &&
			isLayoutNode(n.children[0]) &&
			isLayoutNode(n.children[1])
		);
	}

	return false;
}

/**
 * Remove tabs that reference panels not in the registry.
 *
 * `Object.hasOwn`, not `in`: both the tab ids and the registry come straight out of
 * `JSON.parse(localStorage)`, and `in` walks the prototype chain — a stored tab named
 * `toString` or `constructor` would survive the prune and reach the renderer as a function.
 */
function pruneInvalidTabs(node: LayoutNode, panels: Record<string, PanelDefinition>): void {
	if (node.type === 'leaf') {
		const leaf = node as LeafNode;
		leaf.tabs = leaf.tabs.filter((id) => Object.hasOwn(panels, id));
		if (leaf.tabs.length > 0 && !leaf.tabs.includes(leaf.activeTab)) {
			leaf.activeTab = leaf.tabs[0];
		}
		return;
	}
	pruneInvalidTabs(node.children[0], panels);
	pruneInvalidTabs(node.children[1], panels);
}

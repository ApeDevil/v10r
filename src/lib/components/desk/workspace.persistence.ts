import type { DockLayoutState } from '#lib/desk/layout.types.ts';
import { canonicalJson } from '#lib/utils/canonical-json.ts';
import { browser } from '$app/env';
import { isLayoutNode } from './dock.persistence';
import type { Workspace } from './workspace.types';

export const WORKSPACES_KEY = 'desk-workspaces';
const CURRENT_VERSION = 1;

export interface WorkspacesPersistedState {
	version: number;
	activeId: string | null;
	workspaces: Workspace[];
}

export function saveWorkspaceStore(
	workspaces: Workspace[],
	activeId: string | null,
	storageKey = WORKSPACES_KEY,
): void {
	if (!browser) return;
	try {
		const state: WorkspacesPersistedState = { version: CURRENT_VERSION, activeId, workspaces };
		localStorage.setItem(storageKey, JSON.stringify(state));
	} catch {
		// Silently fail (e.g., storage full)
	}
}

export function loadWorkspaceStore(storageKey = WORKSPACES_KEY): WorkspacesPersistedState | null {
	if (!browser) return null;
	try {
		const raw = localStorage.getItem(storageKey);
		if (!raw) return null;

		const state = JSON.parse(raw) as WorkspacesPersistedState;
		if (!state || state.version !== CURRENT_VERSION) return null;
		if (!Array.isArray(state.workspaces)) return null;

		return { ...state, workspaces: state.workspaces.filter(isRestorable) };
	} catch {
		return null;
	}
}

/** A workspace whose stored layout the dock cannot render is left out: switching to it would take the Desk down. */
function isRestorable(workspace: { layout?: unknown } | null): boolean {
	const layout = workspace?.layout as Partial<Workspace['layout']> | undefined;
	return !!layout?.panels && isLayoutNode(layout.root);
}

export function buildWorkspacesFromServer(
	serverWorkspaces: Array<{
		id: string;
		name: string;
		layout: unknown;
		sortOrder: number;
		createdAt: string;
		updatedAt: string;
	}>,
): Workspace[] {
	return serverWorkspaces.filter(isRestorable).map((w) => ({
		id: w.id,
		name: w.name,
		layout: w.layout as Workspace['layout'],
		sortOrder: w.sortOrder,
		createdAt: w.createdAt,
		updatedAt: w.updatedAt,
	}));
}

/** What the server is known to hold, so that leaving the page sends only what it lacks. */
export function createServerWorkspaceRecord(
	serverWorkspaces: ReadonlyArray<{ id: string; layout: unknown }>,
	serverActiveId: string | null,
) {
	const layouts = new Map(serverWorkspaces.map(({ id, layout }) => [id, canonicalJson(layout)]));
	let activeId = serverActiveId;
	return {
		holds: (id: string, layout: DockLayoutState) => activeId === id && layouts.get(id) === canonicalJson(layout),
		confirm(active: string, saved?: { id: string; layout: DockLayoutState }) {
			activeId = active;
			if (saved) layouts.set(saved.id, canonicalJson(saved.layout));
		},
	};
}

<script lang="ts">
import type { Snippet } from 'svelte';
import { untrack } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import { apiFetch } from '#lib/api.ts';
import { ConfirmDialog } from '#lib/components/composites/confirm-dialog/index.ts';
import type { ActivityBarItem, DockLayoutState, LayoutNode, PanelDefinition } from '#lib/desk/layout.types.ts';
import * as m from '#lib/paraglide/messages.js';
import { browser } from '$app/env';
import DeskPreferencesDialog from './DeskPreferencesDialog.svelte';
import DeskShortcuts from './DeskShortcuts.svelte';
import DockActivityBar from './DockActivityBar.svelte';
import DockMobileCommandsDrawer from './DockMobileCommandsDrawer.svelte';
import DockMobileControls from './DockMobileControls.svelte';
import DockMobilePanelsDrawer from './DockMobilePanelsDrawer.svelte';
import DockMobileView from './DockMobileView.svelte';
import DockNode from './DockNode.svelte';
import { createDeferredWrite, type DeferredWrite } from './deferred-write';
import { setDeskBusContext } from './desk-bus.svelte';
import { getContextRegistryVersion, setContextFocus } from './desk-context.state.svelte';
import {
	buildThemeFromServer,
	clearDeskSettings,
	DEFAULT_THEME,
	loadDeskSettings,
	saveDeskSettings,
} from './desk-settings.persistence';
import { setDeskSettingsContext } from './desk-settings.state.svelte';
import type { DeskTheme } from './desk-settings.types';
import { collapseEmptyLeaves, collectPanelIds, findNode, withoutPanelTypes } from './dock.operations';
import { DOCK_LAYOUT_KEY, loadDockState, saveDockState } from './dock.persistence';
import { type DockState, setDockContext } from './dock.state.svelte';
import { setDockMobileContext } from './dock-mobile.state.svelte';
import { fileIdOfPanel, filePanelId, findFilePanel } from './file-panel';
import { focusPanel } from './panel-actions';
import { setPanelMenusContext } from './panel-menus.state.svelte';
import {
	buildWorkspacesFromServer,
	createServerWorkspaceRecord,
	loadWorkspaceStore,
	saveWorkspaceStore,
	WORKSPACES_KEY,
} from './workspace.persistence';
import { setWorkspaceContext } from './workspace.state.svelte';
import type { Workspace } from './workspace.types';

interface Props {
	initialRoot: LayoutNode;
	initialPanels: Record<string, PanelDefinition>;
	activityBarItems?: ActivityBarItem[];
	persist?: boolean | string;
	/** Ensure + focus a panel TYPE (e.g. from ?open=). */
	openPanel?: string | null;
	/** Focus an existing panel INSTANCE by id (e.g. from ?panel=). Silent no-op if unknown. */
	focusPanelId?: string | null;
	/**
	 * Open (or focus, if already open) the editor for a blog post by id (e.g. from
	 * ?post=) — the continuation door from a posts list into the desk. The editor
	 * reads its document from the canonical `editor-<postId>` panel id.
	 */
	openPostId?: string | null;
	/**
	 * How the compact (<768px) chrome is placed relative to the dock box.
	 *  'floating' — open-panels tab strip on top + a floating controls pill
	 *               (commands | panels) beside the shell FAB. Chrome overlays
	 *               are position:absolute inside .dock-layout, never `fixed`.
	 *  'bar'      — contained bottom switcher strip; content never occluded.
	 *               Required for embedded consumers (a 500px demo card cannot
	 *               host floating chrome — its overlay surfaces portal to body).
	 */
	mobileChrome?: 'floating' | 'bar';
	/**
	 * Prefix for the theme and workspace keys in localStorage, so a demo Desk keeps its own
	 * preferences apart from the Desk's. Unset, the Desk's own keys are used.
	 */
	storageNamespace?: string;
	/** Whether the user is authenticated (enables DB persistence). */
	authenticated?: boolean;
	/** Server-loaded desk theme (from DB). Null = no DB row yet. */
	serverTheme?: {
		workspace: Record<string, string | undefined>;
		typeStyles: Record<string, { bg?: string; border?: string }>;
		activePresetId: string | null;
	} | null;
	/** Server-loaded user presets (from DB). */
	serverPresets?: Array<{
		id: string;
		name: string;
		workspace: Record<string, string | undefined>;
		typeStyles: Record<string, { bg?: string; border?: string }>;
	}>;
	/** Server-loaded workspaces (from DB). */
	serverWorkspaces?: Array<{
		id: string;
		name: string;
		layout: unknown;
		sortOrder: number;
		createdAt: string;
		updatedAt: string;
	}>;
	/** Server-loaded active workspace ID. */
	serverActiveWorkspaceId?: string | null;
	/** Fires after any panel close — the host wires undo UX (e.g. toast calling `restore`). */
	onPanelClosed?: (panel: PanelDefinition, restore: () => void) => void;
	/** Panel types whose name, file and position are never written to browser storage. Turns named layouts off as well. */
	privatePanelTypes?: readonly string[];
	/** Hands the host the dock, to open panels from outside it. */
	onready?: (dock: DockState) => void;
	panelContent: Snippet<[string]>;
	class?: string;
}

let {
	initialRoot,
	initialPanels,
	activityBarItems,
	persist = false,
	openPanel,
	focusPanelId = null,
	openPostId = null,
	mobileChrome = 'floating',
	storageNamespace,
	authenticated = false,
	serverTheme = null,
	serverPresets = [],
	serverWorkspaces = [],
	serverActiveWorkspaceId = null,
	onPanelClosed,
	privatePanelTypes = [],
	onready,
	panelContent,
	class: className,
}: Props = $props();

// Mobile (<768px) renders a single-panel view with a bottom switcher instead
// of the split tree — contexts, persistence, and state below are shared by
// both modes (desk is ssr=false, so the SSR fallback never paints).
const isDesktop = new MediaQuery('(min-width: 768px)', true);

// svelte-ignore state_referenced_locally
const persistKey = typeof persist === 'string' ? persist : DOCK_LAYOUT_KEY;
// svelte-ignore state_referenced_locally
const themeKey = storageNamespace ? `${storageNamespace}:desk-theme` : undefined;
// svelte-ignore state_referenced_locally
const workspacesKey = storageNamespace ? `${storageNamespace}:desk-workspaces` : WORKSPACES_KEY;

// Try to restore persisted state, fall back to initial
// Merge initialPanels over saved panels so config changes (label, icon) always win
// svelte-ignore state_referenced_locally
const saved = persist ? loadDockState(persistKey) : null;
// svelte-ignore state_referenced_locally
// Object.hasOwn, not `in`: the saved keys come from localStorage, and `in` finds inherited
// members — a stored panel id of `constructor` would pass, then spread a *function* (which
// has no own enumerable properties) and enter mergedPanels as a real key.
const mergedPanels = saved?.panels
	? Object.fromEntries(
			Object.entries(saved.panels)
				.filter(([id, p]) => Object.hasOwn(initialPanels, id) || (p?.type && fileIdOfPanel(id)))
				.map(([id, p]) => [id, { ...p, ...initialPanels[id] }]),
		)
	: initialPanels;

// Re-prune the saved tree against mergedPanels — the mergedPanels filter may have
// removed panels still referenced in tabs, leaving orphaned empty leaves.
function pruneAndCollapse(node: LayoutNode, panels: Record<string, PanelDefinition>): LayoutNode {
	const strip = (n: LayoutNode): LayoutNode => {
		if (n.type === 'leaf') {
			const tabs = n.tabs.filter((id) => Object.hasOwn(panels, id));
			return { ...n, tabs, activeTab: tabs.includes(n.activeTab) ? n.activeTab : (tabs[0] ?? '') };
		}
		return { ...n, children: [strip(n.children[0]), strip(n.children[1])] } as LayoutNode;
	};
	return collapseEmptyLeaves(strip(node)) ?? initialRoot;
}

// svelte-ignore state_referenced_locally
const restoredRoot = saved?.root ? pruneAndCollapse(saved.root, mergedPanels) : initialRoot;
// Restore focus only if the saved leaf survived pruning — the total getter
// would fall back anyway, but a validated seed keeps the raw state honest.
// svelte-ignore state_referenced_locally
const restoredFocus =
	saved?.focusedLeafId && findNode(restoredRoot, saved.focusedLeafId)?.type === 'leaf' ? saved.focusedLeafId : null;
// svelte-ignore state_referenced_locally
const dock = setDockContext(restoredRoot, mergedPanels, saved?.activityBarPosition ?? 'left', restoredFocus, {
	// The closure runs post-init, so referencing `dock` here is safe. Restore is
	// a plain re-add (closePanel keeps the definition in the registry).
	onPanelClosed: (panel) => onPanelClosed?.(panel, () => dock.addPanel(panel)),
	activityBarItems,
	namedLayouts: privatePanelTypes.length === 0,
});
untrack(() => onready?.(dock));

// Panel menu registry — context-scoped so two DockLayouts never share one.
const panelMenus = setPanelMenusContext();

// Mobile chrome state (surface discriminator + unsaved-close confirm) —
// context-scoped for the same reason.
const mobile = setDockMobileContext();

// Overlay auto-close: every focus REQUEST (tab tap, drawer row, ?open=, AI
// effect — focusSeq counts repeats too) surfaces a panel, and closing whatever
// covers it is part of that action, not the caller's job (effect contract).
$effect(() => {
	void dock.focusSeq;
	mobile.close();
});

// Mobile projections (cheap; only rendered <768px).
const mobileOpenIds = $derived(collectPanelIds(dock.root));
const mobileVisibleId = $derived(dock.focusedPanelId);

// THE focus follower: panel menus and the AI desk context track the dock's
// focused panel from exactly one place. setContextFocus no-ops until the
// panel registers context, so the effect also re-runs on the context
// registry version to retry for just-mounted panels.
$effect(() => {
	const id = dock.focusedPanelId;
	panelMenus.setFocused(id);
	void getContextRegistryVersion();
	setContextFocus(id);
});

const bus = setDeskBusContext();

// Priority: server data (DB) > localStorage cache > defaults
// svelte-ignore state_referenced_locally
const hasServerData = authenticated && serverTheme !== null;
// svelte-ignore state_referenced_locally
const initialTheme: DeskTheme = hasServerData
	? buildThemeFromServer(serverTheme, serverPresets)
	: ((browser ? loadDeskSettings(themeKey) : null) ?? DEFAULT_THEME);

// DB sync callbacks (no-op when not authenticated / no server data).
// Every call goes through `apiFetch` — `/api/desk/` is not CSRF-exempt, so a
// bare `fetch` is rejected with 403 `csrf_failed` before it ever reaches a route.
async function saveThemeToApi(theme: DeskTheme) {
	try {
		await apiFetch('/api/desk/theme', {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				workspace: theme.workspace,
				typeStyles: theme.typeStyles,
				activePresetId: theme.activePresetId,
			}),
		});
	} catch {
		/* silent — localStorage is the fallback */
	}
}

// svelte-ignore state_referenced_locally
const deskSettings = setDeskSettingsContext(initialTheme, {
	onCommit: (theme) => {
		// Always cache to localStorage for instant next-load
		saveDeskSettings(theme, themeKey);
		if (authenticated) saveThemeToApi(theme);
	},
	onCreatePreset: async (name, workspace, typeStyles) => {
		if (!authenticated) return null;
		try {
			const res = await apiFetch('/api/desk/theme', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'create-preset', name, workspace, typeStyles }),
			});
			const data = await res.json();
			// `apiOk` wraps every payload in `{ data }` — see api/response.ts.
			return data.data?.preset?.id ?? null;
		} catch {
			return null;
		}
	},
	onDeletePreset: async (presetId) => {
		if (!authenticated) return false;
		try {
			// Item route, no body: the repo has no body-carrying DELETE anywhere.
			const res = await apiFetch(`/api/desk/theme/presets/${encodeURIComponent(presetId)}`, {
				method: 'DELETE',
			});
			return res.ok;
		} catch {
			return false;
		}
	},
});

// A signed-in user's workspaces are the server's alone: this browser's copy may be another account's.
// svelte-ignore state_referenced_locally
const localWorkspaces = authenticated ? null : loadWorkspaceStore(workspacesKey);
// svelte-ignore state_referenced_locally
const initialWorkspaces: Workspace[] = localWorkspaces?.workspaces ?? buildWorkspacesFromServer(serverWorkspaces);
// svelte-ignore state_referenced_locally
const initialActiveWorkspaceId = localWorkspaces ? localWorkspaces.activeId : serverActiveWorkspaceId;

// svelte-ignore state_referenced_locally
const serverRecord = createServerWorkspaceRecord(serverWorkspaces, serverActiveWorkspaceId);

async function syncWorkspace(
	data: { save?: { id: string; layout: DockLayoutState }; activate: string },
	init?: RequestInit,
) {
	try {
		const res = await apiFetch('/api/desk/workspaces/sync', {
			...init,
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(data),
		});
		if (res.ok) serverRecord.confirm(data.activate, data.save);
	} catch {
		/* silent */
	}
}

// svelte-ignore state_referenced_locally
const workspace = setWorkspaceContext(initialWorkspaces, initialActiveWorkspaceId, dock, {
	onSync: (data) => {
		if (authenticated) void syncWorkspace(data);
	},
	onCreate: async (data) => {
		if (!authenticated) return null;
		try {
			const res = await apiFetch('/api/desk/workspaces', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(data),
			});
			const result = await res.json();
			const id: string | null = result.data?.id ?? null;
			if (id) serverRecord.confirm(id, { id, layout: data.layout });
			return id;
		} catch {
			return null;
		}
	},
	onUpdate: async (id, data) => {
		if (!authenticated) return;
		try {
			await apiFetch(`/api/desk/workspaces/${id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(data),
			});
		} catch {
			/* silent */
		}
	},
	onDelete: async (id) => {
		if (!authenticated) return;
		try {
			await apiFetch(`/api/desk/workspaces/${id}`, { method: 'DELETE' });
		} catch {
			/* silent */
		}
	},
});

/**
 * Read every nested property of a reactive value without copying it — inside an
 * effect this subscribes to the whole tree, so in-place mutations (resizeSplit
 * writes `sizes[0]` directly) re-run the effect just as `$state.snapshot()` would,
 * minus the deep clone per change.
 */
function trackDeep(value: unknown): void {
	if (value === null || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (let i = 0; i < value.length; i++) trackDeep(value[i]);
		return;
	}
	for (const key in value) trackDeep((value as Record<string, unknown>)[key]);
}

const pendingWrites: DeferredWrite[] = [];

// Debounced persistence. The effect only subscribes (trackDeep); the deep copy is
// taken once, when the debounce fires — a split drag changes the tree every frame,
// and cloning it per frame was work thrown away by the next one.
// svelte-ignore state_referenced_locally
if (persist && browser) {
	const dockWrite = createDeferredWrite(persistKey, () => {
		const { root, panels } = withoutPanelTypes(
			$state.snapshot(dock.root) as LayoutNode,
			$state.snapshot(dock.panels) as Record<string, PanelDefinition>,
			privatePanelTypes,
		);
		saveDockState(root, panels, persistKey, dock.activityBarPosition, dock.focusedLeafId ?? undefined);
		if (workspace.activeId) workspace.onDockChange();
	});
	pendingWrites.push(dockWrite);
	$effect(() => {
		if (workspace.isSwitching) return;
		trackDeep(dock.root);
		trackDeep(dock.panels);
		void dock.activityBarPosition;
		void dock.focusedLeafId;
		dockWrite.schedule();
	});
}

// svelte-ignore state_referenced_locally
if (browser && !authenticated && dock.namedLayouts) {
	const workspacesWrite = createDeferredWrite(workspacesKey, () =>
		saveWorkspaceStore($state.snapshot(workspace.workspaces) as Workspace[], workspace.activeId, workspacesKey),
	);
	pendingWrites.push(workspacesWrite);
	$effect(() => {
		trackDeep(workspace.workspaces);
		void workspace.activeId;
		workspacesWrite.schedule();
	});
}

// On page exit, deliver the pending browser writes and the workspace layout the server lacks.
//
// `fetch(keepalive)` rather than `navigator.sendBeacon`: beacon cannot set
// headers, so it can never satisfy the `x-requested-with` CSRF check that
// guards `/api/desk/`. `keepalive` survives unload AND carries headers — the
// same transport `analytics/transport.ts` falls back to. Note both draw on the
// SAME ~64 KiB per-origin keepalive quota; a layout tree is a few KB.
//
// `pagehide` rather than `beforeunload`: merely registering `beforeunload`
// disables bfcache in Chrome/Safari and is unreliable on mobile — see
// analytics/journey-beacon.ts.
if (browser) {
	function handlePageHide() {
		for (const pending of pendingWrites) pending.flush();
		const id = workspace.activeId;
		if (!authenticated || !id) return;
		const layout = workspace.captureLayout();
		if (!serverRecord.holds(id, layout))
			void syncWorkspace({ save: { id, layout }, activate: id }, { keepalive: true });
	}
	$effect(() => {
		window.addEventListener('pagehide', handlePageHide);
		return () => window.removeEventListener('pagehide', handlePageHide);
	});
}

// Desk settings persistence — localStorage cache (DB save happens via onCommit callback)
if (browser) {
	$effect(() => {
		const theme = $state.snapshot(deskSettings.theme) as DeskTheme;
		const timer = setTimeout(() => saveDeskSettings(theme, themeKey), 300);
		return () => clearTimeout(timer);
	});
}

// One-time migration: if authenticated but server has no theme, push localStorage to DB
// svelte-ignore state_referenced_locally
if (browser && authenticated && !hasServerData) {
	const localTheme = loadDeskSettings(themeKey);
	if (localTheme) {
		const builtInIds = new Set(['preset-default', 'preset-midnight', 'preset-forest']);
		const userPresets = localTheme.presets
			.filter((p) => !p.builtIn && !builtInIds.has(p.id))
			.map((p) => ({ name: p.name, workspace: p.workspace, typeStyles: p.typeStyles }));

		apiFetch('/api/desk/theme', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				action: 'migrate',
				workspace: localTheme.workspace,
				typeStyles: localTheme.typeStyles,
				activePresetId: localTheme.activePresetId,
				userPresets,
			}),
		})
			.then((res) => {
				if (res.ok)
					res.json().then((d) => {
						// `apiOk` wraps in `{ data }`.
						if (d.data?.migrated) clearDeskSettings(themeKey);
					});
			})
			.catch(() => {});
	}
}

// CSS variable injection from desk settings onto the layout container
let layoutEl = $state<HTMLElement | undefined>(undefined);
if (browser) {
	let prevKeys = new Set<string>();
	$effect(() => {
		if (!layoutEl) return;
		const vars = deskSettings.cssVarsMap;
		const currentKeys = new Set<string>();
		for (const [prop, value] of vars) {
			layoutEl.style.setProperty(prop, value);
			currentKeys.add(prop);
		}
		for (const key of prevKeys) {
			if (!currentKeys.has(key)) layoutEl.style.removeProperty(key);
		}
		prevKeys = currentKeys;
	});
}

// Open (ensure + FOCUS) a panel type via prop (e.g. from ?open=). ensurePanelType
// focuses existing instances and addPanel focuses insertions, so the panel
// surfaces on every surface — no auto-focus fallback effect needed (the dock's
// focusedLeafId getter is total). The action is untracked: the effect must
// depend on the PROP only, or closing the opened panel would resurrect it on
// the next tree change.
// svelte-ignore state_referenced_locally
$effect(() => {
	if (!openPanel) return;
	const def = Object.values(initialPanels).find((p) => p.type === openPanel);
	if (!def) return;
	untrack(() => dock.ensurePanelType(openPanel, def.label, def.icon));
});

// Focus a specific panel INSTANCE via prop (e.g. from ?panel=). Silent no-op
// when the id is not in the tree — a bad deep link must never error a workspace.
$effect(() => {
	if (!focusPanelId) return;
	const id = focusPanelId;
	untrack(() => focusPanel(dock, id));
});

// Open the editor for a post via prop (e.g. from ?post=): the same path the
// Explorer's Open takes and the bot's `desk:open_panel` effect — focus the open
// instance, else add the canonical `editor-<postId>` panel (addPanel focuses).
$effect(() => {
	if (!openPostId) return;
	const postId = openPostId;
	untrack(() => {
		const open = findFilePanel(dock.root, dock.panels, 'editor', postId);
		if (open) {
			focusPanel(dock, open);
			return;
		}
		const def = initialPanels.editor;
		dock.addPanel({
			id: filePanelId('editor', postId),
			type: 'editor',
			label: def?.label ?? 'Editor',
			icon: def?.icon,
			closable: true,
			meta: { fileId: postId },
		});
	});
});
</script>

<div
	bind:this={layoutEl}
	class="dock-layout {className ?? ''}"
	data-bar-position={isDesktop.current ? dock.activityBarPosition : 'mobile'}
>
	<DeskShortcuts desktop={isDesktop.current} />
	<DeskPreferencesDialog desktop={isDesktop.current} />

	{#if isDesktop.current}
		{#if activityBarItems && activityBarItems.length > 0}
			<DockActivityBar
				items={activityBarItems}
				position={dock.activityBarPosition}
			/>
		{/if}

		<div class="dock-content">
			<DockNode node={dock.root} {panelContent} />
		</div>
	{:else}
		<DockMobileView
			items={activityBarItems ?? []}
			chrome={mobileChrome}
			openPanelIds={mobileOpenIds}
			visibleId={mobileVisibleId}
			{panelContent}
		/>
		{#if mobileChrome === 'floating'}
			<DockMobileControls openCount={mobileOpenIds.length} />
			<DockMobilePanelsDrawer
				items={activityBarItems ?? []}
				openPanelIds={mobileOpenIds}
				visibleId={mobileVisibleId}
			/>
			<DockMobileCommandsDrawer openPanelIds={mobileOpenIds} visibleId={mobileVisibleId} />
		{/if}
	{/if}

	<!-- Unsaved-close confirm — one dialog for every close route on both projections. -->
	<ConfirmDialog
		bind:open={() => dock.pendingClose !== null, (value) => { if (!value) dock.cancelPendingClose(); }}
		title={m.composites_dock_unsaved_close_title()}
		description={dock.pendingClose
			? dock.pendingClose.panels.length === 1
				? m.composites_dock_unsaved_close_desc({ label: dock.pendingClose.panels[0].label })
				: m.composites_dock_unsaved_close_desc_many({ count: dock.pendingClose.panels.length })
			: undefined}
		destructive
		confirmLabel={m.composites_dock_unsaved_close_confirm()}
		onconfirm={() => dock.confirmPendingClose()}
		oncancel={() => dock.cancelPendingClose()}
	/>
</div>

<style>
	.dock-layout {
		/* relative: mobile floating chrome anchors to the DOCK BOX (never the
		   viewport), so an embedded DockLayout stays contained in its card. */
		position: relative;
		display: grid;
		height: 100%;
		width: 100%;
		overflow: hidden;
		background: var(--color-bg);
	}

	.dock-layout[data-bar-position='left'] {
		grid-template-areas: 'bar content';
		grid-template-columns: auto 1fr;
		grid-template-rows: 1fr;
	}

	.dock-layout[data-bar-position='right'] {
		grid-template-areas: 'content bar';
		grid-template-columns: 1fr auto;
		grid-template-rows: 1fr;
	}

	.dock-layout[data-bar-position='top'] {
		grid-template-areas: 'bar' 'content';
		grid-template-columns: 1fr;
		grid-template-rows: auto 1fr;
	}

	.dock-layout[data-bar-position='bottom'] {
		grid-template-areas: 'content' 'bar';
		grid-template-columns: 1fr;
		grid-template-rows: 1fr auto;
	}

	/* Mobile mode: one content area — DockMobileView lays out its own rows
	   (tabs / stack / optional bar); floating chrome overlays it. */
	.dock-layout[data-bar-position='mobile'] {
		grid-template-areas: 'content';
		grid-template-columns: 1fr;
		grid-template-rows: 1fr;
	}

	.dock-content {
		grid-area: content;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
</style>

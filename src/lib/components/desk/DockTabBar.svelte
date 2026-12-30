<script lang="ts">
import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';
import { trackCommand } from '#lib/analytics/telemetry.ts';
import {
	contextMenuContentVariants,
	contextMenuItemVariants,
	contextMenuSeparatorVariants,
	contextMenuShortcutVariants,
} from '#lib/components/composites/context-menu/index.ts';
import type { MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import type { LeafNode } from '#lib/desk/layout.types.ts';
import * as m from '#lib/paraglide/messages.js';
import { shownShortcut } from '#lib/shortcuts/index.ts';
import { useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';
import { CLOSE_PANEL_SHORTCUT } from './compose-menus';
import DockLeafMenu from './DockLeafMenu.svelte';
import { getDeskSettings } from './desk-settings.state.svelte';
import { getDockContext } from './dock.state.svelte';
import { duplicatePanel } from './panel-actions';
import { PREFERENCES_SHORTCUT } from './view-menu';

interface Props {
	leaf: LeafNode;
	/** The composed array for this leaf's active tab (compose-menus.ts) — rendered as-is. */
	menus?: MenuBarMenu[];
	class?: string;
}

let { leaf, menus = [], class: className }: Props = $props();

const dock = getDockContext();
const id = $props.id();
const tabId = (panelId: string) => `${id}-${panelId}`;
const deskSettings = getDeskSettings();

// Relative elevation — one rung above the surface that owns the trigger.
const s = useSurface();

/** Close every tab of this leaf except `keepPanelId`, one guard prompt for the batch. */
function closeOthers(keepPanelId: string) {
	dock.requestClosePanels(
		leaf.tabs.filter((id) => id !== keepPanelId),
		() => dock.closeOtherPanels(leaf.id, keepPanelId),
	);
}

function closeAll() {
	dock.requestClosePanels(leaf.tabs, () => dock.closeAllPanels(leaf.id));
}

/** The tab's right-click is a door too: recorded like the explorer's, by row label. */
function runTabCommand(label: string, run: () => void) {
	trackCommand('context-menu', `Tab › ${label}`);
	run();
}

let dragId = $state<string | null>(null);
let ghostEl = $state<HTMLElement | null>(null);
let startX = 0;
let startY = 0;
let didDrag = false;
const DRAG_THRESHOLD = 5;

function handlePointerDown(e: PointerEvent, panelId: string) {
	if (e.button !== 0) return;

	e.preventDefault();
	dragId = panelId;
	startX = e.clientX;
	startY = e.clientY;
	didDrag = false;

	// Use document-level listeners so drag works across leaves
	document.addEventListener('pointermove', handleDocumentPointerMove);
	document.addEventListener('pointerup', handleDocumentPointerUp);
}

function handleDocumentPointerMove(e: PointerEvent) {
	if (!dragId) return;

	const dx = e.clientX - startX;
	const dy = e.clientY - startY;

	if (!didDrag && Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return;

	if (!didDrag) {
		didDrag = true;
		dock.startDrag(dragId, leaf.id);
		createGhost(e);
	}

	if (ghostEl) {
		ghostEl.style.left = `${e.clientX - 40}px`;
		ghostEl.style.top = `${e.clientY - 12}px`;
	}
}

function handleDocumentPointerUp(_e: PointerEvent) {
	document.removeEventListener('pointermove', handleDocumentPointerMove);
	document.removeEventListener('pointerup', handleDocumentPointerUp);

	if (!dragId) return;

	if (didDrag) {
		dock.endDrag();
		removeGhost();
	} else {
		dock.activateTab(leaf.id, dragId);
	}

	dragId = null;
	didDrag = false;
}

function handleKeyDown(e: KeyboardEvent, panelId: string, index: number) {
	if (e.key === 'Escape' && dock.dragState) {
		dock.cancelDrag();
		removeGhost();
		document.removeEventListener('pointermove', handleDocumentPointerMove);
		document.removeEventListener('pointerup', handleDocumentPointerUp);
		dragId = null;
		didDrag = false;
		return;
	}

	if (e.key === 'Enter' || e.key === ' ') {
		e.preventDefault();
		dock.activateTab(leaf.id, panelId);
		return;
	}

	if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
		const dir = e.key === 'ArrowLeft' ? -1 : 1;
		const newIndex = index + dir;
		if (newIndex >= 0 && newIndex < leaf.tabs.length) {
			dock.reorderTab(leaf.id, panelId, newIndex);
			requestAnimationFrame(() => document.getElementById(tabId(panelId))?.focus());
		}
	}
}

function createGhost(e: PointerEvent) {
	if (!dragId) return;
	const panel = dock.panels[dragId];
	if (!panel) return;

	const ghost = document.createElement('div');
	ghost.className = 'dock-drag-ghost';
	ghost.textContent = panel.label;
	ghost.style.cssText = `
			position: fixed;
			left: ${e.clientX - 40}px;
			top: ${e.clientY - 12}px;
			padding: 4px 12px;
			background: var(--surface-2);
			border: 1px solid var(--color-border);
			border-radius: var(--radius-md);
			font-size: 0.75rem;
			color: var(--color-fg);
			pointer-events: none;
			z-index: 9999;
			box-shadow: var(--shadow-lg);
			opacity: 0.9;
		`;
	document.body.appendChild(ghost);
	ghostEl = ghost;
}

function removeGhost() {
	if (ghostEl) {
		ghostEl.remove();
		ghostEl = null;
	}
}
</script>

<div class={cn('dock-tab-bar', className)}>
	<!-- It owns the tabs from outside, because their close and menu buttons may not stand inside a tab list. -->
	<div
		role="tablist"
		aria-label={m.composites_dock_mobile_tabs()}
		aria-owns={leaf.tabs.filter((panelId) => dock.panels[panelId]).map(tabId).join(' ')}
	></div>
	<div class="dock-tab-scroll">
	{#each leaf.tabs as panelId, i (panelId)}
		{@const panel = dock.panels[panelId]}
		{@const isActive = leaf.activeTab === panelId}
		{@const isDragging = dock.dragState?.panelId === panelId}
		{#if panel}
			<ContextMenuPrimitive.Root>
				<ContextMenuPrimitive.Trigger class="dock-tab-ctx-trigger">
					{#snippet child({ props })}
						<div {...props} class={cn('dock-tab', isActive && 'active', isDragging && 'dragging')}>
						<button
							id={tabId(panelId)}
							type="button"
							role="tab"
							aria-selected={isActive}
							tabindex={isActive ? 0 : -1}
							class="dock-tab-name"
							aria-label={panel.indicator ? `${panel.label} (${panel.indicator})` : panel.label}
							onpointerdown={(e) => handlePointerDown(e, panelId)}
							onkeydown={(e) => handleKeyDown(e, panelId, i)}
						>
							{#if panel.icon}
								<span class={cn('dock-tab-icon', panel.icon)}></span>
							{/if}
							<span class="dock-tab-label">{panel.label}</span>
							{#if panel.indicator}
								<span
									class={cn('dock-tab-dot', `dot-${panel.indicator}`)}
									aria-hidden="true"
								></span>
							{/if}
						</button>
							{#if panel.closable !== false}
								<button
									type="button"
									class="dock-tab-close"
									aria-label={m.desk_menu_close_named({ panel: panel.label })}
									tabindex={-1}
									onclick={() => dock.requestClose(panelId)}
								>
									<span class="i-lucide-x"></span>
								</button>
							{/if}
							{#if isActive && menus.length > 0}
								<span class="dock-tab-menu-wrap">
									<DockLeafMenu {menus} />
								</span>
							{/if}
						</div>
					{/snippet}
				</ContextMenuPrimitive.Trigger>

				<ContextMenuPrimitive.Portal>
					<ContextMenuPrimitive.Content {...s.attrs} class={contextMenuContentVariants()} collisionPadding={8}>
						<!-- Shared rows print the chord of the declaration they mirror: Close ↔ the floor's
						     Close Panel, Preferences ↔ View's row. Close Others / Close All are this pane's own. -->
						<ContextMenuPrimitive.Item
							class={contextMenuItemVariants()}
							onclick={() => runTabCommand('Close', () => dock.requestClose(panelId))}
						>
							<span class="i-lucide-x ctx-icon"></span>
							<span class="flex-1">{m.desk_menu_close()}</span>
							<span class={contextMenuShortcutVariants()}>{shownShortcut(CLOSE_PANEL_SHORTCUT)}</span>
						</ContextMenuPrimitive.Item>
						<ContextMenuPrimitive.Item
							class={contextMenuItemVariants()}
							disabled={leaf.tabs.length <= 1}
							onclick={() => runTabCommand('Close Others', () => closeOthers(panelId))}
						>
							<span class="i-lucide-x-circle ctx-icon"></span>
							{m.desk_menu_close_others()}
						</ContextMenuPrimitive.Item>
						<ContextMenuPrimitive.Item
							class={contextMenuItemVariants()}
							onclick={() => runTabCommand('Close All', closeAll)}
						>
							<span class="i-lucide-x-square ctx-icon"></span>
							{m.desk_menu_close_all()}
						</ContextMenuPrimitive.Item>
						<ContextMenuPrimitive.Separator class={contextMenuSeparatorVariants()} />
						<ContextMenuPrimitive.Item
							class={contextMenuItemVariants()}
							onclick={() => runTabCommand('Split Right', () => duplicatePanel(dock, panelId, 'right'))}
						>
							<span class="i-lucide-columns-2 ctx-icon"></span>
							{m.desk_menu_split_right()}
						</ContextMenuPrimitive.Item>
						<ContextMenuPrimitive.Item
							class={contextMenuItemVariants()}
							onclick={() => runTabCommand('Split Down', () => duplicatePanel(dock, panelId, 'bottom'))}
						>
							<span class="i-lucide-rows-2 ctx-icon"></span>
							{m.desk_menu_split_down()}
						</ContextMenuPrimitive.Item>
						<ContextMenuPrimitive.Separator class={contextMenuSeparatorVariants()} />
						<ContextMenuPrimitive.Item
							class={contextMenuItemVariants()}
							onclick={() => runTabCommand('Preferences…', () => deskSettings.openDialog())}
						>
							<span class="i-lucide-settings ctx-icon"></span>
							<span class="flex-1">{m.desk_menu_preferences()}</span>
							<span class={contextMenuShortcutVariants()}>{shownShortcut(PREFERENCES_SHORTCUT)}</span>
						</ContextMenuPrimitive.Item>
					</ContextMenuPrimitive.Content>
				</ContextMenuPrimitive.Portal>
			</ContextMenuPrimitive.Root>
		{/if}
	{/each}
	</div>
</div>

<style>
	.dock-tab-bar {
		display: flex;
		align-items: stretch;
		gap: 0;
		background: var(--desk-shell-bg, var(--color-bg));
		min-height: 32px;
		user-select: none;
	}

	.dock-tab-scroll {
		display: flex;
		align-items: stretch;
		flex: 1;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.dock-tab-scroll::-webkit-scrollbar {
		display: none;
	}

	.dock-tab-menu-wrap {
		display: flex;
		align-items: center;
		flex-shrink: 0;
	}

	.dock-tab {
		display: flex;
		align-items: center;
		gap: 4px;
		padding-right: 10px;
		font-size: 0.75rem;
		line-height: 1;
		color: var(--color-muted);
		background: transparent;
		border-right: 1px solid var(--desk-shell-border, var(--color-border));
		border-bottom: 1px solid var(--desk-shell-border, var(--color-border));
		white-space: nowrap;
		position: relative;
	}

	.dock-tab-name {
		display: flex;
		align-items: center;
		align-self: stretch;
		gap: 4px;
		padding: 0 0 0 10px;
		font: inherit;
		color: inherit;
		background: none;
		border: none;
		cursor: pointer;
		touch-action: none;
	}

	.dock-tab:hover {
		color: var(--color-fg);
		background: color-mix(in srgb, var(--color-fg) 5%, transparent);
	}

	.dock-tab.active {
		color: var(--color-fg);
		background: var(--desk-panel-bg, var(--surface-1));
		border-top: 2px solid var(--desk-tab-active-indicator, var(--color-primary));
		border-bottom-color: transparent;
	}

	.dock-tab.dragging {
		opacity: 0.4;
	}

	.dock-tab-name:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.dock-tab-icon {
		font-size: 14px;
		flex-shrink: 0;
	}

	.dock-tab-label {
		flex: 1;
		min-width: 0;
	}

	/* Context menu trigger must not add layout */
	:global(.dock-tab-ctx-trigger) {
		display: contents;
	}

	.dock-tab-dot {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		flex-shrink: 0;
	}

	.dock-tab-dot.dot-unsaved {
		background: var(--color-warning);
	}

	.dock-tab-dot.dot-saving {
		background: var(--color-muted);
		animation: dot-pulse 1s ease-in-out infinite;
	}

	.dock-tab-dot.dot-error {
		background: var(--color-error);
	}

	.dock-tab-dot.dot-ai-active {
		background: var(--color-primary);
		animation: dot-pulse 1s ease-in-out infinite;
	}

	.dock-tab-dot.dot-ai-modified {
		background: var(--color-warning);
	}

	.dock-tab-dot.dot-ai-error {
		background: var(--color-error);
	}

	@keyframes dot-pulse {
		50% { opacity: 0.3; }
	}

	.ctx-icon {
		font-size: 14px;
		flex-shrink: 0;
	}

	.dock-tab-close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 16px;
		height: 16px;
		padding: 0;
		color: inherit;
		background: none;
		border: none;
		cursor: pointer;
		border-radius: var(--radius-sm);
		opacity: 0;
		flex-shrink: 0;
		font-size: 12px;
	}

	.dock-tab:hover .dock-tab-close,
	.dock-tab.active .dock-tab-close {
		opacity: 0.6;
	}

	.dock-tab-close:hover {
		opacity: 1 !important;
		background: color-mix(in srgb, var(--color-fg) 15%, transparent);
	}

	/* Context menu highlight — same fix as ContextMenu.svelte */
	:global([data-context-menu-content] [role='menuitem'][data-highlighted]) {
		background-color: color-mix(in srgb, var(--color-muted) 10%, transparent);
	}
</style>

<script lang="ts">
import { ConfirmDialog } from '#lib/components/composites/confirm-dialog/index.ts';
import type { DockState, LayoutNode } from '#lib/components/desk/index.ts';
import { DockLayout } from '#lib/components/desk/index.ts';
import { ChatPanel } from '#lib/components/desk/panels/bot/index.ts';
import { AuthorGate, EditorPanel } from '#lib/components/desk/panels/editor/index.ts';
import { ExplorerPanel } from '#lib/components/desk/panels/explorer/index.ts';
import IOLogPanel from '#lib/components/desk/panels/io-log/IOLogPanel.svelte';
import { MarkdownPanel } from '#lib/components/desk/panels/markdown/index.ts';
import { PreviewPanel } from '#lib/components/desk/panels/preview/index.ts';
import { SpreadsheetPanel } from '#lib/components/desk/panels/spreadsheet/index.ts';
import { type DeskMode, preferDeskMode, preferredDeskMode } from '#lib/desk/desk-mode.ts';
import { DESK_ACTIVITY_BAR_ITEMS, DESK_PANEL_TYPES, DESK_PANELS } from '#lib/desk/panels.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import DeskModeBar from './_local/DeskModeBar.svelte';

const toast = getToast();

const authenticated = $derived(!!page.data.session?.user?.id);
const serverTheme = $derived(page.data.deskTheme ?? null);
const serverPresets = $derived(page.data.deskPresets ?? []);
const serverWorkspaces = $derived(page.data.deskWorkspaces ?? []);
const serverActiveWorkspaceId = $derived(page.data.deskActiveWorkspaceId ?? null);

// ?open=<type> ensures + focuses a panel type; ?panel=<id> deep-links to a
// specific instance (silent no-op on unknown ids); ?post=<pst_…> opens the
// editor for that post (the door from the admin posts list).
let openPanel = $derived(page.url.searchParams.get('open'));
let focusPanelId = $derived(page.url.searchParams.get('panel'));
// Only a well-formed post id becomes a panel — `editor-<junk>` would be a panel no reader can name a document for.
let openPostId = $derived.by(() => {
	const id = page.url.searchParams.get('post');
	return id && /^pst_[A-Za-z0-9]+$/.test(id) ? id : null;
});

// Clean URL params after they're consumed. A shallow `goto`: a cosmetic URL edit must not
// re-run loads, and every navigation hook here returns early on `shallow` (the sidebar
// drawer would otherwise auto-close). Deferred a macrotask so DockLayout's param effects
// observe the values before they vanish.
$effect(() => {
	if (!page.url.searchParams.has('open') && !page.url.searchParams.has('panel') && !page.url.searchParams.has('post'))
		return;
	const timer = setTimeout(
		() => void goto(page.url.pathname, { shallow: true, replace: true, state: page.state ?? {} }),
		0,
	);
	return () => clearTimeout(timer);
});

// A link to a panel or a post means the account's Desk, whichever one was open last.
const linksToAccount = ['open', 'panel', 'post'].some((name) => page.url.searchParams.has(name));
let mode = $state<DeskMode>(linksToAccount ? 'account' : preferredDeskMode());
let leavingUnsaved = $state(false);
let accountDock: DockState | null = null;

function switchMode(next: DeskMode) {
	leavingUnsaved = false;
	mode = next;
	accountDock = null;
	preferDeskMode(next);
}

/** Sheets and records save by themselves and Local keeps its text; only a post in the editor goes with its panel. */
function chooseMode(next: DeskMode) {
	if (mode === 'account' && accountDock && accountDock.unsavedBuffers.size > 0) leavingUnsaved = true;
	else switchMode(next);
}

const initialRoot: LayoutNode = {
	type: 'split',
	id: 'desk-root',
	direction: 'horizontal',
	sizes: [25, 75],
	children: [
		{
			type: 'split',
			id: 'desk-left',
			direction: 'vertical',
			sizes: [55, 45],
			children: [
				{
					type: 'leaf',
					id: 'desk-left-top',
					tabs: ['explorer'],
					activeTab: 'explorer',
				},
				{
					type: 'leaf',
					id: 'desk-left-bottom',
					tabs: ['bot'],
					activeTab: 'bot',
				},
			],
		},
		{
			type: 'split',
			id: 'desk-right',
			direction: 'vertical',
			sizes: [60, 40],
			children: [
				{
					type: 'leaf',
					id: 'desk-right-top',
					tabs: ['editor', 'preview'],
					activeTab: 'editor',
				},
				{
					type: 'leaf',
					id: 'desk-right-bottom',
					tabs: ['spreadsheet'],
					activeTab: 'spreadsheet',
				},
			],
		},
	],
};

/** Resolve panel type — handles dynamic IDs from activity bar (e.g. "editor-1709312345") */
function getPanelType(panelId: string): string | undefined {
	return DESK_PANEL_TYPES.find((t) => panelId === t || panelId.startsWith(`${t}-`));
}
</script>
<div class="desk-page">
	<DeskModeBar {mode} guest={page.data.deskGuest} onchoose={chooseMode} />
	{#if mode === 'local'}
		{#await import('./_local/LocalDesk.svelte') then { default: LocalDesk }}
			<LocalDesk />
		{/await}
	{:else if page.data.deskGuest}
		{#await import('#lib/components/desk/guest/GuestDesk.svelte') then { default: GuestDesk }}
			<GuestDesk />
		{/await}
	{:else}
	<DockLayout
		{initialRoot}
		initialPanels={DESK_PANELS}
		activityBarItems={DESK_ACTIVITY_BAR_ITEMS}
		persist={`desk-layout:${page.data.session?.user?.id}`}
		{openPanel}
		{focusPanelId}
		{openPostId}
		{authenticated}
		{serverTheme}
		{serverPresets}
		{serverWorkspaces}
		{serverActiveWorkspaceId}
		onready={(dock) => {
			accountDock = dock;
		}}
		onPanelClosed={(panel, restore) =>
			toast?.show({
				type: 'info',
				message: `Closed ${panel.label}`,
				duration: 6000,
				action: { label: 'Undo', onclick: restore },
			})}
		class="desk-dock"
	>
		{#snippet panelContent(panelId)}
			{@const type = getPanelType(panelId)}
			<div class="desk-panel">
				{#if type === 'explorer'}
					<ExplorerPanel {panelId} />
				{:else if type === 'editor'}
					<AuthorGate>
						{#snippet children()}
							<EditorPanel {panelId} />
						{/snippet}
					</AuthorGate>
				{:else if type === 'preview'}
					<PreviewPanel {panelId} />
				{:else if type === 'bot'}
					<ChatPanel {panelId} />
				{:else if type === 'spreadsheet'}
					<SpreadsheetPanel {panelId} />
				{:else if type === 'markdown'}
					<MarkdownPanel {panelId} />
				{:else if type === 'record'}
					<!-- Loaded on first use: the attribute editor is the desk's least-opened panel, and its
					     code stays out of the route every desk visit downloads. -->
					{#await import('#lib/components/desk/panels/record/RecordPanel.svelte') then { default: RecordPanel }}
						<RecordPanel {panelId} />
					{/await}
				{:else if type === 'io-log'}
					<IOLogPanel {panelId} />
				{:else}
					<div class="desk-chip"><span class="i-lucide-layout-grid"></span> {panelId}</div>
				{/if}
			</div>
		{/snippet}
	</DockLayout>
	{/if}
	<ConfirmDialog
		bind:open={leavingUnsaved}
		title={m.showcase_desk_mode_leave_title()}
		description={m.showcase_desk_mode_leave_text()}
		destructive
		confirmLabel={m.showcase_desk_mode_leave()}
		onconfirm={() => switchMode('local')}
		oncancel={() => (leavingUnsaved = false)}
	/>
</div>

<style>
	.desk-page {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}

	:global(.desk-dock) {
		flex: 1;
		min-height: 0;
	}

	.desk-panel {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}

	.desk-chip {
		position: absolute;
		top: 8px;
		left: 8px;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 10px;
		font-size: 12px;
		font-weight: 500;
		color: var(--color-muted);
		background: color-mix(in srgb, var(--surface-1) 60%, transparent);
		backdrop-filter: blur(4px);
		border-radius: var(--radius-md);
		pointer-events: none;
		z-index: 1;
	}

	.desk-chip span {
		font-size: 14px;
	}


</style>

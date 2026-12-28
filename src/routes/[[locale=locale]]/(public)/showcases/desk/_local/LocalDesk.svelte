<!--
@component
The Desk on a folder of this device, or on a workspace that exists only in this tab where the browser cannot work in
folders. It needs no account and sends nothing: the Explorer and the documents come from there, the saved layout never names a document, and telemetry rests while this is open.
-->
<script lang="ts">
import { untrack } from 'svelte';
import { suspendTelemetry } from '#lib/analytics/telemetry.ts';
import { ConfirmDialog } from '#lib/components/composites/confirm-dialog/index.ts';
import {
	collectLeaves,
	collectPanelIds,
	DockLayout,
	type DockState,
	focusPanel,
	type LayoutNode,
	type PanelDefinition,
} from '#lib/components/desk/index.ts';
import {
	LocalDocumentPanel,
	LocalExplorerPanel,
	localWorkspaceSession,
	nameOf,
} from '#lib/components/desk/local/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { WorkspaceSetupDialog, WorkspaceTabNotice } from '#lib/components/workspace/index.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { canWorkInFolder } from '#lib/workspace/folder-connection.ts';
import type { DocumentId } from '#lib/workspace/identity.ts';
import { createTabWorkspace } from '#lib/workspace/tab-workspace.ts';
import OfflineReadiness from './OfflineReadiness.svelte';

const NAMESPACE = 'desk-local';
const EXPLORER: PanelDefinition = {
	id: 'explorer',
	type: 'explorer',
	label: 'Explorer',
	icon: 'i-lucide-folder-tree',
	closable: true,
};
const START: LayoutNode = { type: 'leaf', id: 'local-start', tabs: ['explorer'], activeTab: 'explorer' };
const EXPLORER_SHARE: [number, number] = [28, 72];

const session = localWorkspaceSession();
const toast = getToast();

let dock = $state.raw<DockState | null>(null);
let setupOpen = $state(false);
let backupOpen = $state(false);
/** The dialog is loaded when it is first asked for, and stays. */
let backupWanted = $state(false);
const folders = canWorkInFolder();
/** What to do once the person has agreed to lose unsaved text. */
let discarding = $state.raw<(() => void) | null>(null);

$effect(() => suspendTelemetry());

const documentOf = (panel: PanelDefinition | undefined) =>
	panel?.type === 'document' ? (panel.meta?.fileId as DocumentId) : null;

const panelsShowing = (id: DocumentId) =>
	dock ? collectPanelIds(dock.root).filter((panelId) => documentOf(dock?.panels[panelId]) === id) : [];

function showDocument(id: DocumentId) {
	const document = session.openDocument(id);
	if (!document || !dock) return;
	const [shown] = panelsShowing(id);
	if (shown) {
		focusPanel(dock, shown);
		return;
	}
	const panel: PanelDefinition = {
		id: `document-${id}`,
		type: 'document',
		label: nameOf(document.path),
		icon: 'i-lucide-file-text',
		closable: true,
		meta: { fileId: id },
	};
	const leaves = collectLeaves(dock.root);
	const beside = leaves.find((leaf) => leaf.tabs.some((tab) => dock?.panels[tab]?.type === 'document'));
	if (beside) return dock.addPanel(panel, { leafId: beside.id, zone: 'center' });
	const [first] = leaves;
	dock.addPanel(panel, first && { leafId: first.id, zone: first.tabs.length > 0 ? 'right' : 'center' });
	const split = dock.root;
	if (split.type === 'split' && leaves.length === 1) dock.resizeSplit(split.id, EXPLORER_SHARE);
}

/** Whatever this tab still holds comes back after another mode or page. */
function reopenDocuments(ready: DockState) {
	dock = ready;
	for (const id of session.documents.keys()) showDocument(id);
}

function closed(panel: PanelDefinition, restore: () => void) {
	const id = documentOf(panel);
	if (id && !session.documents.has(id)) return;
	const undo = () => {
		if (!id || session.openDocument(id)) restore();
	};
	if (id && panelsShowing(id).length === 0) {
		if (session.documents.get(id)?.needsAttention) return session.discardDocument(id);
		void session.closeDocument(id, () => panelsShowing(id).length > 0);
	}
	toast?.show({
		type: 'info',
		message: m.showcase_desk_guest_closed({ panel: panel.label }),
		duration: 6000,
		action: { label: m.showcase_desk_guest_undo(), onclick: undo },
	});
}

/** The dock shows what the session knows: names, unsaved marks, and no panel for a document that is gone. */
$effect(() => {
	if (!dock) return;
	for (const panel of Object.values(dock.panels)) {
		const id = documentOf(panel);
		if (!id) continue;
		const document = session.documents.get(id);
		if (!document) {
			untrack(() => dock?.removePanel(panel.id));
			continue;
		}
		const indicator = document.needsAttention ? 'unsaved' : document.holdsUnsavedText ? 'saving' : undefined;
		dock.updatePanel(panel.id, { label: nameOf(document.path), indicator });
	}
});

async function leaveFolder(leave: () => void) {
	await session.saveAll();
	if (session.losesOnLeaving) discarding = leave;
	else leave();
}

/** A backup reads what is stored, so typed text is stored first. */
async function openBackups() {
	await session.saveAll();
	backupWanted = true;
	backupOpen = true;
}

function showUnsaved() {
	for (const document of session.unsaved) showDocument(document.ref.document);
}
</script>

<div class="local-desk" data-testid="local-desk">
	{#if session.place}
		{#if session.tab}<WorkspaceTabNotice tab={session.tab} onsave={openBackups} />{/if}
		<header>
			{#if session.connection}
				<p>
					<strong>{m.workspace_local_working_in({ folder: session.connection.folder.name })}</strong>
					<span class="note">{m.workspace_local_only_copy()}</span>
				</p>
			{/if}
			{#if session.unsaved.length > 0}
				<p role="status">
					{m.workspace_local_unsaved({ count: session.unsaved.length })}
					<Button size="sm" variant="outline" onclick={showUnsaved}>{m.workspace_local_show()}</Button>
				</p>
			{/if}
			<OfflineReadiness />
			<div class="actions">
				<Button size="sm" variant="outline" onclick={openBackups}>{m.workspace_backup_title()}</Button>
				{#if folders}
					<Button size="sm" variant="outline" onclick={() => leaveFolder(() => (setupOpen = true))}>
						{session.connection ? m.workspace_local_change_folder() : m.workspace_setup_choose()}
					</Button>
				{/if}
				<Button size="sm" variant="outline" onclick={() => leaveFolder(() => session.disconnect())}>
					{session.connection ? m.workspace_local_disconnect() : m.workspace_local_end_tab()}
				</Button>
			</div>
		</header>
		{#if session.accessLost}
			<div class="lost" role="alert">
				<p>{m.workspace_local_access_lost()}</p>
				<Button size="sm" onclick={() => session.reconnect()}>{m.workspace_setup_reconnect()}</Button>
			</div>
		{/if}
		<DockLayout
			initialRoot={START}
			initialPanels={{ explorer: EXPLORER }}
			activityBarItems={[{ panelType: 'explorer', icon: 'i-lucide-folder-tree', label: 'Explorer', shortcut: 'Ctrl+Shift+E' }]}
			persist={`${NAMESPACE}:layout`}
			storageNamespace={NAMESPACE}
			privatePanelTypes={['document']}
			onready={reopenDocuments}
			onPanelClosed={closed}
			class="flex-1 min-h-0"
		>
			{#snippet panelContent(panelId)}
				{@const id = documentOf(dock?.panels[panelId])}
				{#if id}
					<LocalDocumentPanel {panelId} documentId={id} onopen={showDocument} />
				{:else}
					<LocalExplorerPanel {panelId} onopen={showDocument} />
				{/if}
			{/snippet}
		</DockLayout>
	{:else}
		<div class="start">
			<h2>{m.workspace_setup_title()}</h2>
			{#if folders}
				<p>{m.workspace_setup_intro()}</p>
				<p>{m.workspace_setup_risk_text()}</p>
				<Button onclick={() => (setupOpen = true)}>{m.workspace_setup_choose()}</Button>
			{:else}
				<p>{m.workspace_setup_unsupported_title()}. {m.workspace_setup_unsupported_text()}</p>
				<p>{m.workspace_backup_tab_text()}</p>
				<Button onclick={() => session.openTab(createTabWorkspace())}>{m.workspace_local_start_in_tab()}</Button>
			{/if}
			<Button variant="outline" onclick={openBackups}>{m.workspace_backup_open_heading()}</Button>
			<OfflineReadiness />
		</div>
	{/if}
</div>

<WorkspaceSetupDialog
	bind:open={setupOpen}
	locale={getLocale()}
	onconnected={(connection) => void session.connect(connection)}
/>
{#if backupWanted}
	{#await import('#lib/components/workspace/WorkspaceBackupDialog.svelte') then { default: WorkspaceBackupDialog }}
		<WorkspaceBackupDialog
			bind:open={backupOpen}
			locale={getLocale()}
			place={session.place}
			onopenedintab={(tab) => void session.openTab(tab)}
			onprojectadded={() => void session.refresh()}
		/>
	{/await}
{/if}
<ConfirmDialog
	bind:open={() => discarding !== null, (open) => { if (!open) discarding = null; }}
	title={session.tab ? m.workspace_backup_tab_title() : m.workspace_local_discard_title()}
	description={session.tab ? m.workspace_backup_tab_leave() : m.workspace_local_discard_text({ count: session.unsaved.length })}
	destructive
	confirmLabel={m.workspace_local_discard()}
	onconfirm={() => {
		discarding?.();
		discarding = null;
	}}
	oncancel={() => (discarding = null)}
/>

<style>
	.local-desk {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
	}

	header,
	.lost {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2) var(--spacing-4);
		padding: var(--spacing-2) var(--spacing-4);
		font-size: var(--text-fluid-sm);
		border-bottom: 1px solid var(--color-border);
	}

	.lost {
		background: var(--color-error-bg);
	}

	p {
		margin: 0;
	}

	.note {
		color: var(--color-muted);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-left: auto;
	}

	.start {
		display: grid;
		justify-items: start;
		gap: var(--spacing-4);
		max-width: 40rem;
		margin: auto;
		padding: var(--spacing-6);
	}

	h2 {
		margin: 0;
		font-size: var(--text-fluid-lg);
	}
</style>

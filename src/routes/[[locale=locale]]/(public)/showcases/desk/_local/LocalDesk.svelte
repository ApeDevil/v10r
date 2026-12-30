<!--
@component
The Desk on a folder of this device, or on a workspace that exists only in this tab where the browser cannot work in
folders. It needs no account and sends nothing: the Explorer and the documents come from there, the saved layout never names a document, and telemetry rests while this is open.
-->
<script lang="ts">
import { onMount, untrack } from 'svelte';
import { suspendTelemetry } from '#lib/analytics/telemetry.ts';
import { type DropdownItem, DropdownMenu } from '#lib/components/composites/dropdown-menu/index.ts';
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
	folderOf,
	LocalDocumentPanel,
	LocalExplorerPanel,
	localWorkspaceSession,
	nameOf,
	problemText,
	provideSheetDrawing,
	shownName,
} from '#lib/components/desk/local/index.ts';
import { Button, IconButton } from '#lib/components/primitives/index.ts';
import { WorkspaceLeaveQuestion, WorkspaceSetupDialog, WorkspaceTabNotice } from '#lib/components/workspace/index.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { getToast } from '#lib/state/toast.svelte.ts';
import { canWorkInFolder } from '#lib/workspace/folder-connection.ts';
import type { DocumentId } from '#lib/workspace/identity.ts';
import { rememberedFolder, rememberFolder } from '#lib/workspace/remembered-folders.ts';
import BetaNote from './BetaNote.svelte';
import LocalDeskStart from './LocalDeskStart.svelte';
import { OfflineReadiness } from './offline-readiness.svelte.ts';

const NAMESPACE = 'desk-local';
const EXPLORER: PanelDefinition = {
	id: 'explorer',
	type: 'explorer',
	label: m.desk_explorer_title(),
	icon: 'i-lucide-folder-tree',
	closable: true,
};
const START: LayoutNode = { type: 'leaf', id: 'local-start', tabs: ['explorer'], activeTab: 'explorer' };
const EXPLORER_SHARE: [number, number] = [28, 72];

provideSheetDrawing(() => import('./SheetDrawing.svelte'));

const session = localWorkspaceSession();
const toast = getToast();

let dock = $state.raw<DockState | null>(null);
let setupOpen = $state(false);
let setupStart = $state<'start' | 'create' | 'open'>('start');
let remembered = $state(true);
const offline = new OfflineReadiness();
let backupOpen = $state(false);
/** The dialog is loaded when it is first asked for, and stays. */
let backupWanted = $state(false);
const folders = canWorkInFolder();
let question = $state<{ ask: (next: () => void) => Promise<void> }>();

$effect(() => suspendTelemetry());

onMount(offline.refresh);

const titleOf = (id: DocumentId, path: string) => shownName(path, session.kinds.get(id));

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
		label: titleOf(id, document.path),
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

/** Two open documents of the same name are told apart by their folders. */
function tabTitles(): Map<DocumentId, string> {
	const open = [...session.documents.values()].map(({ ref, path }) => ({
		id: ref.document,
		path,
		title: titleOf(ref.document, path),
	}));
	return new Map(
		open.map(({ id, path, title }) => {
			const isAlone = open.every((other) => other.id === id || other.title !== title);
			return [id, isAlone ? title : `${title} · ${nameOf(folderOf(path)) || (session.contents?.name ?? '')}`];
		}),
	);
}

/** The dock shows what the session knows: names, unsaved marks, and no panel for a document that is gone. */
$effect(() => {
	if (!dock) return;
	const titles = tabTitles();
	for (const panel of Object.values(dock.panels)) {
		const id = documentOf(panel);
		if (!id) continue;
		const document = session.documents.get(id);
		if (!document) {
			untrack(() => dock?.removePanel(panel.id));
			continue;
		}
		const indicator = document.needsAttention ? 'unsaved' : document.holdsUnsavedText ? 'saving' : undefined;
		dock.updatePanel(panel.id, { label: titles.get(id) ?? panel.label, indicator });
	}
});

/** A backup reads what is stored, so typed text is stored first. */
async function openBackups() {
	await session.saveAll();
	await session.takeChangedPictures();
	backupWanted = true;
	backupOpen = true;
}

/** Documents that a new, opened or reconnected workspace starts with. */
$effect(() => {
	const { toShow } = session;
	if (!dock || toShow.length === 0) return;
	untrack(() => {
		session.toShow = [];
		for (const id of toShow) showDocument(id);
	});
});

$effect(() => {
	const { connection } = session;
	remembered = true;
	if (connection)
		void rememberedFolder(connection.workspace).then((known) => {
			if (session.connection === connection) remembered = known !== undefined;
		});
});

async function remember() {
	const { connection } = session;
	if (!connection) return;
	remembered = await rememberFolder(connection.folder, connection.workspace);
	toast?.show({
		type: remembered ? 'success' : 'warning',
		message: remembered ? m.workspace_local_remembered() : m.workspace_setup_not_remembered(),
	});
}

/** Asked once there is something to come back to, and not again for this folder after a no. */
let declined = $state<string>();
const asksToRemember = $derived(
	session.connection !== null && session.savedHere && !remembered && declined !== session.connection.workspace,
);

const isOnTop = (id: DocumentId) =>
	dock !== null && collectLeaves(dock.root).some((leaf) => documentOf(dock?.panels[leaf.activeTab ?? '']) === id);

/** A document that is on the screen says itself what is wrong. */
const hiddenInNeed = $derived(
	[...session.documents.values()].find(({ needsAttention, ref }) => needsAttention && !isOnTop(ref.document)),
);

const prepareOffline = () =>
	offline.prepare((ready) =>
		toast?.show({
			type: ready ? 'success' : 'error',
			message: ready ? m.workspace_offline_ready() : m.workspace_offline_failed(),
		}),
	);

/** Files that nothing in the page takes, not even a field for files. The browser would leave the Desk to open them. */
const isUntaken = (event: DragEvent): event is DragEvent & { dataTransfer: DataTransfer } =>
	!event.defaultPrevented &&
	!(event.target instanceof HTMLInputElement) &&
	event.dataTransfer?.types.includes('Files') === true;

function dragFiles(event: DragEvent) {
	if (!isUntaken(event)) return;
	event.preventDefault();
	event.dataTransfer.dropEffect = 'copy';
}

async function dropFiles(event: DragEvent) {
	if (!isUntaken(event)) return;
	event.preventDefault();
	if (!session.contents) {
		toast?.show({ type: 'info', message: m.workspace_local_drop_needs_project() });
		return;
	}
	await session.importDropped(event.dataTransfer, '');
	const showsExplorer = dock && Object.values(dock.panels).some(({ type }) => type === 'explorer');
	if (session.problem && !showsExplorer) toast?.show({ type: 'error', message: problemText(session.problem) });
}

function openSetup(start: typeof setupStart) {
	setupStart = start;
	setupOpen = true;
}

const leaveThen = (next: () => void) => () => void question?.ask(next);

const workspaceMenu = $derived<DropdownItem[]>([
	{ label: m.workspace_backup_title(), icon: 'i-lucide-archive', onclick: openBackups },
	...(folders
		? [
				{
					label: session.connection ? m.workspace_local_change_folder() : m.workspace_setup_choose(),
					icon: 'i-lucide-folder-open',
					onclick: leaveThen(() => openSetup('start')),
				},
			]
		: []),
	...(session.connection && !remembered
		? [{ label: m.workspace_local_remember_folder(), icon: 'i-lucide-bookmark', onclick: remember }]
		: []),
	...(offline.canPrepare
		? [{ label: m.workspace_offline_prepare(), icon: 'i-lucide-cloud-off', onclick: prepareOffline }]
		: offline.text
			? [{ label: offline.text, icon: 'i-lucide-cloud-off', disabled: true }]
			: []),
	{ separator: true },
	{
		label: session.connection ? m.workspace_local_disconnect() : m.workspace_local_end_tab(),
		icon: 'i-lucide-log-out',
		onclick: leaveThen(() => session.disconnect()),
	},
]);
</script>

<svelte:window onfocus={offline.refresh} ondragover={dragFiles} ondrop={dropFiles} />

<div class="local-desk" data-testid="local-desk" data-offline={offline.state}>
	{#if session.place}
		{#if session.tab && !session.tabNoticeRead}
			<WorkspaceTabNotice tab={session.tab} onsave={openBackups} onread={() => (session.tabNoticeRead = true)} />
		{/if}
		<header>
			<BetaNote />
			<p>
				<strong>{session.connection?.name ?? m.workspace_local_only_in_tab()}</strong>
				{#if hiddenInNeed}
					<span role="status">{m.workspace_local_attention({ name: titleOf(hiddenInNeed.ref.document, hiddenInNeed.path) })}</span>
				{:else if offline.state === 'preparing'}
					<span class="note" role="status">{offline.text}</span>
				{:else if asksToRemember}
					<span class="note" title={m.workspace_local_remember_question()}>{m.workspace_local_remember_question()}</span>
				{:else if session.connection}
					<span class="note">{m.workspace_local_only_copy()}</span>
				{:else if session.onlyInThisTab}
					<span class="note">{m.workspace_local_tab_changed()}</span>
				{/if}
			</p>
			{#if hiddenInNeed}
				{@const { document } = hiddenInNeed.ref}
				<Button size="sm" variant="outline" onclick={() => showDocument(document)}>{m.workspace_local_show()}</Button>
			{:else if asksToRemember}
				<Button size="sm" onclick={remember}>{m.workspace_local_remember()}</Button>
				<IconButton size="sm" icon="i-lucide-x" label={m.workspace_local_remember_no()} title={m.workspace_local_remember_no()} onclick={() => (declined = session.connection?.workspace)} />
			{:else if session.tab && session.tabNoticeRead}
				<Button size="sm" variant="ghost" onclick={openBackups}>{m.workspace_backup_save()}</Button>
			{/if}
			<DropdownMenu items={workspaceMenu}>
				{#snippet trigger({ props })}
					<Button {...props} size="sm" variant="outline">{m.workspace_local_menu()}</Button>
				{/snippet}
			</DropdownMenu>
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
			activityBarItems={[{ panelType: 'explorer', icon: 'i-lucide-folder-tree', label: m.desk_explorer_title(), shortcut: 'Ctrl+Shift+E' }]}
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
		<LocalDeskStart {offline} onoffline={prepareOffline} onsetup={openSetup} onbackup={openBackups} />
	{/if}
</div>

<WorkspaceSetupDialog
	bind:open={setupOpen}
	start={setupStart}
	locale={getLocale()}
	onconnected={(connection, how) => void session.enter(connection, how)}
/>
{#if backupWanted}
	{#await import('#lib/components/workspace/WorkspaceBackupDialog.svelte') then { default: WorkspaceBackupDialog }}
		<WorkspaceBackupDialog
			bind:open={backupOpen}
			locale={getLocale()}
			place={session.place}
			onopenedintab={(tab) => void session.openTab(tab)}
			onprojectadded={() => void session.refresh()}
			onbackedup={(backup) => session.noteBackup(backup)}
		/>
	{/await}
{/if}
<WorkspaceLeaveQuestion bind:this={question} {session} />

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
		align-items: center;
		gap: var(--spacing-2);
		padding: 0 var(--spacing-4);
		font-size: var(--text-fluid-sm);
		border-bottom: 1px solid var(--color-border);
	}

	/* The height never depends on what is said here, so nothing below moves while a person types. */
	header {
		flex: none;
		height: 2.5rem;
	}

	header p {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.lost {
		flex-wrap: wrap;
		padding-block: var(--spacing-2);
	}

	.lost {
		background: color-mix(in srgb, var(--color-error) 12%, var(--color-bg));
	}

	p {
		margin: 0;
	}

	.note {
		color: var(--color-muted);
	}
</style>

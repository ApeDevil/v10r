<script lang="ts">
import type { MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import { Button, FileInput, IconButton, Input, Select } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DocumentId } from '#lib/workspace/identity.ts';
import { getPanelMenus } from '../panel-menus.state.svelte.ts';
import type { ContextMenuCallbacks } from '../panels/explorer/context-menu-items.ts';
import ExplorerTree from '../panels/explorer/ExplorerTree.svelte';
import MoveToDialog from '../panels/explorer/MoveToDialog.svelte';
import type { ExplorerNode } from '../panels/explorer/node.ts';
import { shownName } from './document-kind.ts';
import { problemText } from './local-messages.ts';
import { documentIcon, folderForNew, LOCAL_ROOT, localNodes, pathOfNode } from './local-nodes.ts';
import { localWorkspaceSession } from './local-workspace-session.svelte.ts';
import { NEW_DOCUMENTS, type NewDocument } from './new-documents.ts';
import { folderOf, nameOf, pathIn, typedName } from './project-tree.ts';

interface Props {
	panelId: string;
	onopen: (document: DocumentId) => void;
}

let { panelId, onopen }: Props = $props();

const session = localWorkspaceSession();
const { explorer } = session;
const panelMenus = getPanelMenus();

let moving = $state.raw<ExplorerNode | null>(null);
let naming = $state(false);
let newName = $state('');

let words = $state('');
let search = $state.raw<{ words: string; found: readonly DocumentId[] | null } | null>(null);
let searching = $state(false);
let dropFolder = $state<string | null>(null);
let RecentlyDeleted = $state.raw<typeof import('./RecentlyDeleted.svelte').default | null>(null);
let showsDeleted = $state(false);

const readableProjects = $derived(
	session.projects.flatMap((project) => ('name' in project ? [{ id: project.id, name: project.name }] : [])),
);
const otherProjects = $derived(session.projects.filter((project) => project.state !== 'ready'));
const foundDocuments = $derived.by(() => {
	const found = new Set(search?.found);
	return session.contents?.documents.filter(({ id }) => found.has(id)) ?? [];
});
const outside = $derived(session.adoptable);
const copyName = (name: string) => m.workspace_local_copy({ name });

$effect(() => explorer.setNodes(session.tree ? localNodes(session.tree, session.kinds) : []));

/** Looks into the documents once the person stops typing for a moment. */
$effect(() => {
	const { contents } = session;
	const asked = words.trim();
	if (!contents || !asked) {
		search = null;
		return;
	}
	const stop = new AbortController();
	const timer = setTimeout(async () => {
		searching = true;
		const found = await import('./document-search.ts')
			.then(({ findDocuments }) => findDocuments(session.storage, contents, asked, stop.signal))
			.catch(() => null);
		if (stop.signal.aborted) return;
		searching = false;
		search = { words: asked, found };
	}, 300);
	return () => {
		clearTimeout(timer);
		stop.abort();
		searching = false;
	};
});

const documentIdOf = (node: ExplorerNode) => node.id as DocumentId;

async function createProject(event: SubmitEvent) {
	event.preventDefault();
	await session.createProject(newName);
	if (session.problem) return;
	naming = false;
	newName = '';
}

async function createDocument(node: ExplorerNode | null | undefined, kind: NewDocument = 'markdown') {
	const folder = folderForNew(node);
	const { baseName, content, ending } = NEW_DOCUMENTS[kind];
	const created = await session.createDocument(folder, baseName(), content, ending);
	if (!created) return;
	explorer.expanded.add(folder ? `folder:${folder}` : LOCAL_ROOT);
	explorer.selectedId = created;
	session.typeInto = kind === 'markdown' || kind === 'text' ? created : null;
	onopen(created);
}

async function importInto(files: readonly File[], folder: string) {
	if (files.length === 0) return;
	const added = await session.importFiles(files, folder);
	if (added.length === 0) return;
	explorer.expanded.add(folder ? `folder:${folder}` : LOCAL_ROOT);
	if (added.length > 1) return;
	explorer.selectedId = added[0];
	onopen(added[0]);
}

function takeChosenFiles(event: Event & { currentTarget: HTMLInputElement }) {
	const files = [...(event.currentTarget.files ?? [])];
	event.currentTarget.value = '';
	void importInto(files, folderForNew(chosen()));
}

/** The folder of the project under the pointer. */
const folderUnder = ({ target }: DragEvent) => {
	const id = target instanceof Element ? target.closest<HTMLElement>('[data-node]')?.dataset.node : undefined;
	const node = id ? explorer.getNode(id) : null;
	return node ? pathOfNode(node) : '';
};

const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') && session.tree !== null;

function dragFiles(event: DragEvent) {
	if (!event.dataTransfer || !carriesFiles(event)) return;
	event.preventDefault();
	event.dataTransfer.dropEffect = 'copy';
	dropFolder = folderUnder(event);
}

function dropFiles(event: DragEvent) {
	dropFolder = null;
	if (!event.dataTransfer || !carriesFiles(event)) return;
	event.preventDefault();
	void importInto([...event.dataTransfer.files], folderUnder(event));
}

async function showDeleted() {
	RecentlyDeleted ??= (await import('./RecentlyDeleted.svelte').catch(() => null))?.default ?? null;
	showsDeleted = true;
}

function showVersions(node: ExplorerNode) {
	onopen(documentIdOf(node));
	session.versionsOf = documentIdOf(node);
}

function createFolder(node: ExplorerNode | null | undefined) {
	const parent = folderForNew(node);
	const path = session.createFolder(parent, m.workspace_local_new_folder());
	if (!path) return;
	explorer.expanded.add(parent ? `folder:${parent}` : LOCAL_ROOT);
	explorer.setNodes(session.tree ? localNodes(session.tree, session.kinds) : []);
	explorer.startRename(`folder:${path}`);
}

async function placeAt(node: ExplorerNode, path: string) {
	if (node.source === 'local-folder') {
		await session.moveFolder(pathOfNode(node), path);
		if (!session.problem && explorer.expanded.has(node.id)) explorer.expanded.add(`folder:${path}`);
	} else if (node.source === 'local-document') await session.moveDocument(documentIdOf(node), path);
}

/** The tree hands over the node with the typed name as its label. */
function rename(node: ExplorerNode) {
	if (node.source === 'virtual') return void session.renameProject(node.label);
	const path = pathOfNode(node);
	const name = typedName(node.label, node.source === 'local-document' ? nameOf(path) : '');
	if (name.includes('/')) session.problem = { kind: 'name', problem: 'unsafe-character' };
	else void placeAt(node, pathIn(folderOf(path), name));
}

function move(nodeId: string, targetId: string | null) {
	const node = explorer.getNode(nodeId);
	const target = targetId ? explorer.getNode(targetId) : null;
	if (node) void placeAt(node, pathIn(target ? pathOfNode(target) : '', nameOf(pathOfNode(node))));
}

function remove(node: ExplorerNode) {
	explorer.cancelDelete();
	if (node.source === 'local-folder') void session.deleteFolder(pathOfNode(node));
	else if (node.source === 'local-document') void session.deleteDocument(documentIdOf(node));
	else if (node.source === 'local-asset') void session.deleteAsset(pathOfNode(node));
}

function open(node: ExplorerNode) {
	explorer.selectedId = node.id;
	if (node.isFolder) explorer.toggleExpanded(node.id);
	else if (node.source === 'local-document') onopen(documentIdOf(node));
	else if (node.source === 'local-unlisted') session.explainFile(pathOfNode(node));
}

const callbacks: ContextMenuCallbacks = {
	onOpen: open,
	onRename: rename,
	onDelete: remove,
	onDuplicate: (node) => void session.duplicateDocument(documentIdOf(node), copyName),
	onNewDocument: (node) => void createDocument(node),
	onNewTextFile: (node) => void createDocument(node, 'text'),
	onNewSpreadsheet: (node) => void createDocument(node, 'sheet'),
	onNewTable: (node) => void createDocument(node, 'table'),
	onNewRecord: (node) => void createDocument(node, 'record'),
	onNewFolder: createFolder,
	onAdopt: (node) => void session.adoptFile(pathOfNode(node)),
	onEarlierVersions: showVersions,
	onForget: (node) => void session.forgetMissing(documentIdOf(node)),
	onMoveRequest: (node) => {
		moving = node;
	},
	onMove: move,
};

const chosen = () => (explorer.selectedId ? explorer.getNode(explorer.selectedId) : null);

const NEW_ITEMS: readonly [NewDocument, label: () => string, command: string, icon: string][] = [
	['markdown', () => m.desk_explorer_new_document(), 'New Document', 'i-lucide-plus'],
	['text', () => m.desk_explorer_new_text_file(), 'New Text File', 'i-lucide-file-text'],
	['sheet', () => m.desk_explorer_new_spreadsheet(), 'New Spreadsheet', 'i-lucide-sheet'],
	['table', () => m.desk_explorer_new_table(), 'New CSV Table', 'i-lucide-table'],
	['record', () => m.desk_explorer_new_record(), 'New Record', 'i-lucide-list-tree'],
];

const menus = $derived<MenuBarMenu[]>([
	{
		label: m.desk_menu_file(),
		command: 'File',
		items: [
			...NEW_ITEMS.map(([kind, label, command, icon]) => ({
				label: label(),
				command,
				icon,
				disabled: !session.tree,
				onSelect: () => createDocument(chosen(), kind),
			})),
			{
				label: m.desk_explorer_new_folder(),
				command: 'New Folder',
				icon: 'i-lucide-folder-plus',
				disabled: !session.tree,
				onSelect: () => createFolder(chosen()),
			},
			{ type: 'separator' },
			{
				label: m.workspace_local_recently_deleted(),
				command: 'Recently Deleted',
				icon: 'i-lucide-archive-restore',
				disabled: !session.tree,
				onSelect: showDeleted,
			},
			{
				label: m.desk_menu_refresh(),
				command: 'Refresh',
				icon: 'i-lucide-refresh-cw',
				onSelect: () => session.refresh(),
			},
		],
	},
]);

$effect(() => panelMenus.register(panelId, { menuBar: menus }));
</script>

<div
	class="local-explorer"
	class:dropping={dropFolder !== null}
	role="region"
	aria-label={m.desk_explorer_title()}
	aria-busy={session.busy}
	ondragover={dragFiles}
	ondragleave={() => (dropFolder = null)}
	ondrop={dropFiles}
>
	<div class="row">
		{#if readableProjects.length > 0}
			<Select
				class="h-9 min-w-0 flex-1"
				aria-label={m.workspace_local_project()}
				disabled={session.busy}
				options={readableProjects.map(({ id, name }) => ({ value: id, label: name }))}
				bind:value={() => session.contents?.id ?? '', (id) => {
					const project = readableProjects.find((readable) => readable.id === id);
					if (project && project.id !== session.contents?.id) void session.selectProject(project.id);
				}}
			/>
			<Button size="sm" variant="outline" aria-expanded={naming} onclick={() => (naming = !naming)}>
				{m.workspace_local_new_project()}
			</Button>
		{:else if !session.busy}
			<p>{m.workspace_local_no_project()}</p>
		{/if}
	</div>
	{#if naming || (readableProjects.length === 0 && !session.busy)}
		<form class="row" autocomplete="off" onsubmit={createProject}>
			<Input class="h-9 flex-1" aria-label={m.workspace_local_project_name()} placeholder={m.workspace_local_project_name()} autocomplete="off" maxlength={120} bind:value={newName} />
			<Button size="sm" type="submit" disabled={session.busy || !newName.trim()}>{m.workspace_local_create()}</Button>
		</form>
	{/if}
	{#if session.tree}
		<div class="row">
			<Button size="sm" variant="outline" disabled={session.busy} onclick={() => createDocument(chosen())}>
				{m.desk_explorer_new_document()}
			</Button>
			<FileInput size="sm" variant="ghost" label={m.workspace_local_import()} multiple disabled={session.busy} onchange={takeChosenFiles} />
			<IconButton size="sm" icon="i-lucide-folder-plus" label={m.desk_explorer_new_folder()} title={m.desk_explorer_new_folder()} disabled={session.busy} onclick={() => createFolder(chosen())} />
			<IconButton size="sm" icon="i-lucide-refresh-cw" label={m.desk_menu_refresh()} title={m.desk_menu_refresh()} disabled={session.busy} onclick={() => session.refresh()} />
		</div>
		<div class="row">
			<Input class="h-9 flex-1" type="search" aria-label={m.workspace_local_find()} placeholder={m.workspace_local_find()} autocomplete="off" maxlength={200} bind:value={words} />
		</div>
	{/if}
	<div class="messages">
		{#if session.problem}<p class="problem" role="alert">{problemText(session.problem)}</p>{/if}
		{#each otherProjects as project}
			<div class="problem" role="alert">
				{#if project.state === 'damaged'}
					{@const { restorable } = project}
					<p>{m.workspace_local_project_damaged({ name: restorable?.name ?? '?' })}</p>
					{#if restorable}
						<Button size="sm" variant="outline" onclick={() => session.restoreProject(restorable.id)}>
							{m.workspace_local_project_restore()}
						</Button>
					{/if}
				{:else if project.state === 'duplicate-project'}
					{@const { id, name, folders } = project}
					<p>{m.workspace_local_project_twice({ name, folders: folders.join(', ') })}</p>
					<Button size="sm" disabled={session.busy} onclick={() => session.keepBothProjects(id, copyName)}>
						{m.workspace_local_keep_both()}
					</Button>
				{:else}
					<p>{m.workspace_setup_problem_newer_format()}</p>
				{/if}
			</div>
		{/each}
		{#if session.justDeleted}
			{@const { documents } = session.justDeleted}
			<div class="message" role="status">
				<p>
					{documents.length === 1
						? m.workspace_local_deleted_one({ name: shownName(documents[0].path, session.kinds.get(documents[0].id)) })
						: m.workspace_local_deleted_many({ count: documents.length })}
				</p>
				<Button size="sm" variant="outline" onclick={() => session.undoDelete()}>{m.workspace_local_undo()}</Button>
				<Button size="sm" variant="ghost" onclick={showDeleted}>{m.workspace_local_recently_deleted()}</Button>
			</div>
		{/if}
		{#if session.linksToUpdate}
			<div class="message" role="status">
				<p>{m.workspace_local_links({ count: session.linksToUpdate.documents.length })}</p>
				<Button size="sm" onclick={() => session.updateLinks()}>{m.workspace_local_links_update()}</Button>
				<Button size="sm" variant="ghost" onclick={() => session.leaveLinks()}>{m.workspace_local_links_leave()}</Button>
			</div>
		{/if}
		{#if outside.length > 0}
			<div class="message">
				<p>{m.workspace_local_outside({ count: outside.length })}</p>
				<Button size="sm" variant="outline" disabled={session.busy} onclick={() => session.adoptAll()}>{m.workspace_local_add_all()}</Button>
			</div>
		{/if}
	</div>
	{#if session.tree}
		{#if words.trim()}
			<div class="found" role="status" aria-busy={searching}>
				{#if search?.found === null}
					<p>{m.workspace_local_find_failed()}</p>
				{:else if search && foundDocuments.length === 0}
					<p>{m.workspace_local_find_none()}</p>
				{:else if search}
					<ul>
						{#each foundDocuments as { id, path } (id)}
							<li>
								<Button size="sm" variant="ghost" class="w-full justify-start" icon={documentIcon(path, session.kinds.get(id))} onclick={() => onopen(id)}>
									<span class="path">{path}</span>
								</Button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{:else}
			<ExplorerTree explorerState={explorer} uploading={[]} {callbacks} />
		{/if}
		{#if session.emptyFolders.length > 0}<p class="note">{m.workspace_local_empty_folder()}</p>{/if}
		{#if dropFolder !== null}<p class="drop-hint" aria-hidden="true">{m.workspace_local_import_drop()}{dropFolder ? ` (${dropFolder})` : ''}</p>{/if}
		<MoveToDialog explorerState={explorer} source={moving} onConfirm={move} onClose={() => (moving = null)} />
	{/if}
</div>

{#if showsDeleted && RecentlyDeleted}<RecentlyDeleted onclose={() => (showsDeleted = false)} />{/if}

<style>
	.local-explorer {
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		font-size: var(--text-fluid-sm);
	}

	.dropping {
		outline: 2px dashed var(--color-primary);
		outline-offset: -4px;
	}

	.row,
	.message {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-1) var(--spacing-2);
		padding: var(--spacing-1) var(--spacing-3);
	}

	p {
		margin: 0;
	}

	.messages {
		flex-shrink: 0;
		max-height: 50%;
		overflow: auto;
	}

	.message p {
		flex: 1 1 10rem;
		overflow-wrap: anywhere;
	}

	.message {
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}

	.problem {
		display: grid;
		justify-items: start;
		gap: var(--spacing-2);
		padding: var(--spacing-2) var(--spacing-3);
		color: var(--color-fg);
		white-space: pre-line;
		overflow-wrap: anywhere;
		background: color-mix(in srgb, var(--color-error) 12%, var(--color-bg));
		border-inline-start: 3px solid var(--color-error);
	}

	.found {
		flex: 1;
		min-height: 0;
		padding: var(--spacing-1) var(--spacing-3);
		overflow: auto;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.path {
		flex: 1;
		min-width: 0;
		text-align: start;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.drop-hint {
		position: absolute;
		inset: auto var(--spacing-2) var(--spacing-2);
		padding: var(--spacing-2);
		text-align: center;
		pointer-events: none;
		background: var(--color-bg);
		border: 1px solid var(--color-primary);
		border-radius: var(--radius-md);
	}

	.note {
		padding: var(--spacing-2) var(--spacing-3);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}
</style>

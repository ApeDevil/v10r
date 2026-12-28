<script lang="ts">
import type { MenuBarMenu } from '#lib/components/composites/menu-bar/types.ts';
import { Button, Input, Select } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DocumentId } from '#lib/workspace/identity.ts';
import { getPanelMenus } from '../panel-menus.state.svelte.ts';
import type { ContextMenuCallbacks } from '../panels/explorer/context-menu-items.ts';
import ExplorerTree from '../panels/explorer/ExplorerTree.svelte';
import MoveToDialog from '../panels/explorer/MoveToDialog.svelte';
import type { ExplorerNode } from '../panels/explorer/node.ts';
import { problemText } from './local-messages.ts';
import { folderForNew, LOCAL_ROOT, localNodes, pathOfNode } from './local-nodes.ts';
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

const readyProjects = $derived(session.projects.flatMap((project) => (project.state === 'ready' ? [project] : [])));
const otherProjects = $derived(session.projects.filter((project) => project.state !== 'ready'));

$effect(() => explorer.setNodes(session.tree ? localNodes(session.tree) : []));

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
	onopen(created);
}

function createFolder(node: ExplorerNode | null | undefined) {
	const parent = folderForNew(node);
	const path = session.createFolder(parent, m.workspace_local_new_folder());
	if (!path) return;
	explorer.expanded.add(parent ? `folder:${parent}` : LOCAL_ROOT);
	explorer.setNodes(session.tree ? localNodes(session.tree) : []);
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
}

const callbacks: ContextMenuCallbacks = {
	onOpen: open,
	onRename: rename,
	onDelete: remove,
	onDuplicate: (node) => void session.duplicateDocument(documentIdOf(node), (name) => m.workspace_local_copy({ name })),
	onNewDocument: (node) => void createDocument(node),
	onNewTextFile: (node) => void createDocument(node, 'text'),
	onNewSpreadsheet: (node) => void createDocument(node, 'sheet'),
	onNewTable: (node) => void createDocument(node, 'table'),
	onNewRecord: (node) => void createDocument(node, 'record'),
	onNewFolder: createFolder,
	onAdopt: (node) => void session.adoptFile(pathOfNode(node)),
	onForget: (node) => void session.forgetMissing(documentIdOf(node)),
	onMoveRequest: (node) => {
		moving = node;
	},
	onMove: move,
};

const chosen = () => (explorer.selectedId ? explorer.getNode(explorer.selectedId) : null);

const NEW_ITEMS: readonly [NewDocument, label: string, icon: string][] = [
	['markdown', 'New Document', 'i-lucide-plus'],
	['text', 'New Text File', 'i-lucide-file-text'],
	['sheet', 'New Spreadsheet', 'i-lucide-sheet'],
	['table', 'New CSV Table', 'i-lucide-table'],
	['record', 'New Record', 'i-lucide-list-tree'],
];

const menus = $derived<MenuBarMenu[]>([
	{
		label: 'File',
		items: [
			...NEW_ITEMS.map(([kind, label, icon]) => ({
				label,
				icon,
				disabled: !session.tree,
				onSelect: () => createDocument(chosen(), kind),
			})),
			{
				label: 'New Folder',
				icon: 'i-lucide-folder-plus',
				disabled: !session.tree,
				onSelect: () => createFolder(chosen()),
			},
			{ type: 'separator' },
			{ label: 'Refresh', icon: 'i-lucide-refresh-cw', onSelect: () => session.refresh() },
		],
	},
]);

$effect(() => panelMenus.register(panelId, { menuBar: menus }));
</script>

<div class="local-explorer" role="region" aria-label="Explorer" aria-busy={session.busy}>
	<div class="projects">
		{#if readyProjects.length > 0}
			<Select
				class="h-9 flex-1"
				aria-label={m.workspace_local_project()}
				disabled={session.busy}
				options={readyProjects.map(({ id, name }) => ({ value: id, label: name }))}
				bind:value={() => session.contents?.id ?? '', (id) => {
					const project = readyProjects.find((ready) => ready.id === id);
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
	{#if naming || (readyProjects.length === 0 && !session.busy)}
		<form class="projects" autocomplete="off" onsubmit={createProject}>
			<Input class="h-9 flex-1" aria-label={m.workspace_local_project_name()} placeholder={m.workspace_local_project_name()} maxlength={120} bind:value={newName} />
			<Button size="sm" type="submit" disabled={session.busy || !newName.trim()}>{m.workspace_local_create()}</Button>
		</form>
	{/if}
	{#if session.tree}
		<div class="projects">
			<Button size="sm" variant="outline" disabled={session.busy} onclick={() => createDocument(chosen())}>
				{m.workspace_local_new_document()}
			</Button>
			<Button size="sm" variant="ghost" disabled={session.busy} onclick={() => createFolder(chosen())}>
				{m.workspace_local_new_folder()}
			</Button>
		</div>
	{/if}
	{#if session.problem}<p class="problem" role="alert">{problemText(session.problem)}</p>{/if}
	{#each otherProjects as project}
		<div class="problem">
			{#if project.state === 'damaged'}
				{@const { restorable } = project}
				<p>{m.workspace_local_project_damaged({ name: restorable?.name ?? '?' })}</p>
				{#if restorable}
					<Button size="sm" variant="outline" onclick={() => session.restoreProject(restorable.id)}>
						{m.workspace_local_project_restore()}
					</Button>
				{/if}
			{:else}
				<p>
					{project.state === 'duplicate-project'
						? m.workspace_local_project_twice({ name: project.name })
						: m.workspace_setup_problem_newer_format()}
				</p>
			{/if}
		</div>
	{/each}
	{#if session.tree}
		<ExplorerTree explorerState={explorer} uploading={[]} {callbacks} />
		{#if session.emptyFolders.length > 0}<p class="note">{m.workspace_local_empty_folder()}</p>{/if}
		<MoveToDialog explorerState={explorer} source={moving} onConfirm={move} onClose={() => (moving = null)} />
	{/if}
</div>

<style>
	.local-explorer {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		font-size: var(--text-fluid-sm);
	}

	.projects {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-2) var(--spacing-3);
	}

	p {
		margin: 0;
	}

	.problem {
		display: grid;
		justify-items: start;
		gap: var(--spacing-2);
		padding: var(--spacing-2) var(--spacing-3);
		color: var(--color-error);
		background: var(--color-error-bg);
	}

	.note {
		padding: var(--spacing-2) var(--spacing-3);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}
</style>

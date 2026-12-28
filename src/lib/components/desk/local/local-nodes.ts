import * as m from '#lib/paraglide/messages.js';
import type { AssetEntry, DocumentEntry } from '#lib/workspace/manifest.ts';
import { documentPathProblem } from '#lib/workspace/portable-path.ts';
import type { ExplorerNode, NodeCapability, NodeSource } from '../panels/explorer/node.ts';
import { endingOf, folderOf, foldersOf, nameOf, type ProjectTree } from './project-tree.ts';

export const LOCAL_ROOT = 'virtual:local';

const folderNodeId = (path: string) => (path ? `folder:${path}` : LOCAL_ROOT);

const node = (
	source: NodeSource,
	path: string,
	look: Pick<ExplorerNode, 'id' | 'icon' | 'iconColor' | 'badge' | 'subtitle'>,
	capabilities: readonly NodeCapability[],
): ExplorerNode => {
	const isFolder = source === 'local-folder';
	return {
		...look,
		source,
		sourceData: { path },
		parentId: folderNodeId(folderOf(path)),
		label: nameOf(path),
		isFolder,
		capabilities: new Set(capabilities),
		sortKey: `${isFolder ? 0 : 1}_${nameOf(path).toLowerCase()}`,
	};
};

/** The path inside the project a node stands for; empty for the project itself. */
export const pathOfNode = ({ sourceData }: ExplorerNode) =>
	typeof sourceData.path === 'string' ? sourceData.path : '';

/** The folder that something new lands in when this node is chosen. */
export const folderForNew = (chosen: ExplorerNode | null | undefined) => {
	if (!chosen) return '';
	return chosen.isFolder ? pathOfNode(chosen) : folderOf(pathOfNode(chosen));
};

const missingBadge = (missing: boolean): ExplorerNode['badge'] =>
	missing ? { text: m.workspace_local_missing(), variant: 'warning' } : undefined;

const NEW_ENTRIES: readonly NodeCapability[] = [
	'new-document',
	'new-text-file',
	'new-spreadsheet',
	'new-table',
	'new-record',
	'new-folder',
];

const documentIcon = (path: string) => {
	const ending = endingOf(path);
	if (ending === '.csv') return 'i-lucide-table';
	return ending === '.json' ? 'i-lucide-braces' : 'i-lucide-file-text';
};

const documentNode = ({ id, path }: DocumentEntry, missing: boolean) =>
	node(
		'local-document',
		path,
		{ id, icon: documentIcon(path), iconColor: 'var(--color-primary)', badge: missingBadge(missing) },
		missing ? ['open', 'forget'] : ['open', 'rename', 'move', 'duplicate', 'delete'],
	);

const assetNode = ({ id, path }: AssetEntry, missing: boolean) =>
	node(
		'local-asset',
		path,
		{ id, icon: 'i-lucide-image', iconColor: 'var(--color-success)', badge: missingBadge(missing) },
		missing ? [] : ['delete'],
	);

const unlistedNode = (path: string) =>
	node(
		'local-unlisted',
		path,
		{ id: `unlisted:${path}`, icon: 'i-lucide-file', subtitle: m.workspace_local_unlisted() },
		documentPathProblem(path) ? [] : ['adopt'],
	);

export function localNodes(tree: ProjectTree): ExplorerNode[] {
	const { contents } = tree;
	const missing = new Set<string>(contents.missing);
	return [
		{
			id: LOCAL_ROOT,
			parentId: null,
			source: 'virtual',
			sourceData: {},
			label: contents.name,
			icon: 'i-lucide-book-open',
			iconColor: 'var(--color-primary)',
			isFolder: true,
			capabilities: new Set<NodeCapability>(['rename', ...NEW_ENTRIES]),
			sortKey: '0',
		},
		...foldersOf(tree).map((path) =>
			node('local-folder', path, { id: folderNodeId(path), icon: 'i-lucide-folder', iconColor: 'var(--color-muted)' }, [
				'rename',
				'move',
				...NEW_ENTRIES,
				'delete',
			]),
		),
		...contents.documents.map((entry) => documentNode(entry, missing.has(entry.id))),
		...contents.assets.map((entry) => assetNode(entry, missing.has(entry.id))),
		...contents.unlisted.map(unlistedNode),
	];
}

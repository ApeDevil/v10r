import * as m from '#lib/paraglide/messages.js';
import type { DocumentId } from '#lib/workspace/identity.ts';
import type { AssetEntry, DocumentEntry } from '#lib/workspace/manifest.ts';
import type { ExplorerNode, NodeCapability, NodeSource } from '../panels/explorer/node.ts';
import { type DocumentKind, shownName } from './document-kind.ts';
import { adoptabilityOf, endingOf, folderOf, foldersOf, nameOf, type ProjectTree } from './project-tree.ts';

export const LOCAL_ROOT = 'virtual:local';

const folderNodeId = (path: string) => (path ? `folder:${path}` : LOCAL_ROOT);

const node = (
	source: NodeSource,
	path: string,
	look: Pick<ExplorerNode, 'id' | 'icon' | 'iconColor' | 'badge' | 'subtitle'> & { label?: string },
	capabilities: readonly NodeCapability[],
): ExplorerNode => {
	const isFolder = source === 'local-folder';
	return {
		label: nameOf(path),
		...look,
		source,
		sourceData: { path },
		parentId: folderNodeId(folderOf(path)),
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

const KIND_TEXT: Record<DocumentKind, () => string> = {
	sheet: m.workspace_local_kind_sheet,
	record: m.workspace_local_kind_record,
};
const KIND_ICON: Record<DocumentKind, string> = { sheet: 'i-lucide-sheet', record: 'i-lucide-list-tree' };

export const documentIcon = (path: string, kind?: DocumentKind) => {
	if (kind) return KIND_ICON[kind];
	const ending = endingOf(path);
	if (ending === '.csv') return 'i-lucide-table';
	return ending === '.json' ? 'i-lucide-braces' : 'i-lucide-file-text';
};

const documentNode = ({ id, path }: DocumentEntry, missing: boolean, kind: DocumentKind | undefined) =>
	node(
		'local-document',
		path,
		{
			id,
			label: shownName(path, kind),
			icon: documentIcon(path, kind),
			iconColor: 'var(--color-primary)',
			badge: missingBadge(missing),
			subtitle: kind && KIND_TEXT[kind](),
		},
		missing ? ['open', 'forget'] : ['open', 'rename', 'move', 'duplicate', 'earlier-versions', 'delete'],
	);

const assetNode = ({ id, path }: AssetEntry, missing: boolean) =>
	node(
		'local-asset',
		path,
		{ id, icon: 'i-lucide-image', iconColor: 'var(--color-success)', badge: missingBadge(missing) },
		missing ? [] : ['open', 'rename', 'move', 'delete'],
	);

const ADOPTING: Record<ReturnType<typeof adoptabilityOf>, readonly NodeCapability[]> = {
	'as-it-is': ['adopt'],
	renamed: ['adopt-renamed'],
	impossible: [],
};

const unlistedNode = (path: string) =>
	node(
		'local-unlisted',
		path,
		{ id: `unlisted:${path}`, icon: 'i-lucide-file', subtitle: m.workspace_local_unlisted() },
		ADOPTING[adoptabilityOf(path)],
	);

export function localNodes(
	tree: ProjectTree,
	kinds: ReadonlyMap<DocumentId, DocumentKind>,
	unlisted: readonly string[],
): ExplorerNode[] {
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
			capabilities: new Set<NodeCapability>(['rename', ...NEW_ENTRIES, 'remove-project']),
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
		...contents.documents.map((entry) => documentNode(entry, missing.has(entry.id), kinds.get(entry.id))),
		...contents.assets.map((entry) => assetNode(entry, missing.has(entry.id))),
		...unlisted.map(unlistedNode),
	];
}

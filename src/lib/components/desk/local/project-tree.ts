import type { AssetId, DocumentId } from '#lib/workspace/identity.ts';
import {
	DOCUMENT_ENDINGS,
	documentPathProblem,
	type PathProblem,
	pathCollisionKey,
	pathProblem,
	pathsCanCoexist,
} from '#lib/workspace/portable-path.ts';
import type { ProjectContents } from '#lib/workspace/storage.ts';

export type RearrangeProblem = PathProblem | 'path-taken' | 'into-itself' | 'holds-other-files';

export interface PlannedMove {
	document: DocumentId;
	path: string;
}

export type RearrangePlan =
	| { status: 'planned'; moves: readonly PlannedMove[]; emptyFolders: readonly string[] }
	| { status: 'refused'; problem: RearrangeProblem };

/** A project's list, with the folders a person made that hold nothing yet: files alone cannot say that they exist. */
export interface ProjectTree {
	contents: ProjectContents;
	emptyFolders: readonly string[];
}

export const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0));
export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const pathIn = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
export const isInFolder = (path: string, folder: string) => path.startsWith(`${folder}/`);

/** The ending that decides which editor opens a document. */
export const endingOf = (path: string) =>
	DOCUMENT_ENDINGS.find((ending) => path.toLowerCase().endsWith(ending)) ?? null;

const filePaths = ({ documents, assets, unlisted }: ProjectContents) => [
	...documents.map(({ path }) => path),
	...assets.map(({ path }) => path),
	...unlisted,
];

function withParents(folder: string): string[] {
	const parts = folder.split('/');
	return parts.map((_, depth) => parts.slice(0, depth + 1).join('/'));
}

export function foldersOf({ contents, emptyFolders }: ProjectTree): string[] {
	const parents = filePaths(contents).map(folderOf).filter(Boolean);
	return [...new Set([...parents, ...emptyFolders].flatMap(withParents))];
}

function firstFree(folder: string, base: string, ending: string, taken: readonly string[]): string {
	for (let copy = 1; ; copy++) {
		const path = pathIn(folder, `${base}${copy === 1 ? '' : ` ${copy}`}${ending}`);
		if (taken.every((other) => pathsCanCoexist(path, other))) return path;
	}
}

export const freeDocumentPath = (
	{ contents, emptyFolders }: ProjectTree,
	folder: string,
	base: string,
	ending = '.md',
) => firstFree(folder, base, ending, [...filePaths(contents), ...emptyFolders]);

export function freeFolderPath(tree: ProjectTree, folder: string, base: string): string {
	const taken = new Set([...filePaths(tree.contents), ...foldersOf(tree)].map(pathCollisionKey));
	for (let copy = 1; ; copy++) {
		const path = pathIn(folder, copy === 1 ? base : `${base} ${copy}`);
		if (!taken.has(pathCollisionKey(path))) return path;
	}
}

/** What was typed, in the form a path needs. A document typed without an ending keeps the one it has. */
export function typedName(typed: string, current: string): string {
	const name = typed.trim().normalize('NFC');
	const ending = endingOf(current);
	return ending && name && !endingOf(name) ? name + ending : name;
}

export function planDocumentMove(tree: ProjectTree, document: DocumentId, path: string): RearrangePlan {
	const others = filePaths(tree.contents).filter(
		(other) => other !== tree.contents.documents.find(({ id }) => id === document)?.path,
	);
	const problem = documentPathProblem(path);
	if (problem) return { status: 'refused', problem };
	if (!others.every((other) => pathsCanCoexist(path, other))) return { status: 'refused', problem: 'path-taken' };
	return { status: 'planned', moves: [{ document, path }], emptyFolders: withoutUsed(tree.emptyFolders, [path]) };
}

const withoutUsed = (folders: readonly string[], paths: readonly string[]) =>
	folders.filter((folder) => !paths.some((path) => isInFolder(path, folder)));

/** A folder is only the names of its documents, so moving it means moving each of them. */
export function planFolderMove(tree: ProjectTree, from: string, to: string): RearrangePlan {
	const { contents, emptyFolders } = tree;
	const problem = pathProblem(to);
	if (problem) return { status: 'refused', problem };
	if (isInFolder(to, from)) return { status: 'refused', problem: 'into-itself' };
	const inside = contents.documents.filter(({ path }) => isInFolder(path, from));
	const missing = new Set<DocumentId | AssetId>(contents.missing);
	const immovable = [...contents.assets.map(({ path }) => path), ...contents.unlisted].some((path) =>
		isInFolder(path, from),
	);
	if (immovable || inside.some(({ id }) => missing.has(id))) return { status: 'refused', problem: 'holds-other-files' };

	const moved = (path: string) => to + path.slice(from.length);
	const moves = inside.map(({ id, path }) => ({ document: id, path: moved(path) }));
	const unusable = moves.map(({ path }) => documentPathProblem(path)).find((found) => found !== null);
	if (unusable) return { status: 'refused', problem: unusable };
	const staying = filePaths(contents).filter((path) => !isInFolder(path, from));
	const elsewhere = foldersOf(tree).filter((folder) => folder !== from && !isInFolder(folder, from));
	const respelled = pathCollisionKey(from) === pathCollisionKey(to);
	const taken = [...staying, ...elsewhere].some((path) => pathCollisionKey(path) === pathCollisionKey(to));
	if (taken && !respelled) return { status: 'refused', problem: 'path-taken' };
	const folders = emptyFolders.map((folder) => (folder === from || isInFolder(folder, from) ? moved(folder) : folder));
	return {
		status: 'planned',
		moves,
		emptyFolders: withoutUsed(
			folders,
			moves.map(({ path }) => path),
		),
	};
}

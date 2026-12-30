import type { AssetId, DocumentId } from '#lib/workspace/identity.ts';
import { pictureEnding } from '#lib/workspace/pictures.ts';
import {
	DOCUMENT_ENDINGS,
	documentPathProblem,
	type PathProblem,
	pathCollisionKey,
	pathProblem,
	pathsCanCoexist,
	usableDocumentPath,
	usablePath,
} from '#lib/workspace/portable-path.ts';
import { isBookkeeping } from '#lib/workspace/program-folders.ts';
import type { ProjectContents } from '#lib/workspace/storage.ts';

/** A file that the project lists. */
export type ProjectFileRef = { kind: 'document'; id: DocumentId } | { kind: 'asset'; id: AssetId };

export type RearrangeProblem = PathProblem | 'path-taken' | 'into-itself' | 'holds-other-files';

export type PlannedMove = ProjectFileRef & { path: string };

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

/** The folder and every folder on the way to it. */
export function withParents(folder: string): string[] {
	const parts = folder.split('/');
	return parts.map((_, depth) => parts.slice(0, depth + 1).join('/'));
}

export function foldersOf({ contents, emptyFolders }: ProjectTree): string[] {
	const shown = { ...contents, unlisted: visibleUnlisted(contents) };
	const parents = filePaths(shown).map(folderOf).filter(Boolean);
	return [...new Set([...parents, ...emptyFolders].flatMap(withParents))];
}

/** A name stands for one file or folder, so of one more name than there are paths, one is free. */
function firstFree(tree: ProjectTree, folder: string, base: string, ending: string): string {
	const taken = new Set([...filePaths(tree.contents), ...foldersOf(tree)].map(pathCollisionKey));
	const named = (copy: number) => pathIn(folder, `${base}${copy === 1 ? '' : ` ${copy}`}${ending}`);
	for (let copy = 1; copy <= taken.size; copy++) if (!taken.has(pathCollisionKey(named(copy)))) return named(copy);
	return named(taken.size + 1);
}

export const freeDocumentPath = (tree: ProjectTree, folder: string, base: string, ending = '.md') =>
	firstFree(tree, folder, base, ending);

export const freeFolderPath = (tree: ProjectTree, folder: string, base: string) => firstFree(tree, folder, base, '');

/** The path itself while nothing is there, and otherwise the same name with a number. */
export function freePathLike(tree: ProjectTree, path: string): string {
	const ending = nameOf(path).slice(nameOf(path).length - (endingOf(path) ?? pictureEnding(path) ?? '').length);
	return firstFree(tree, folderOf(path), nameOf(path).slice(0, nameOf(path).length - ending.length), ending);
}

export const visibleUnlisted = ({ unlisted }: ProjectContents) => unlisted.filter((path) => !isBookkeeping(path));

/** The path that a file can have in a project, null where it is neither a document nor a picture. */
export const listablePath = (path: string) => (pictureEnding(path) ? usablePath(path) : usableDocumentPath(path));

/** How an unlisted file can join the project: under its own name, under a changed one, or not at all. */
export function adoptabilityOf(path: string): 'as-it-is' | 'renamed' | 'impossible' {
	const usable = listablePath(path);
	if (usable === null) return 'impossible';
	return usable === path.normalize('NFC') ? 'as-it-is' : 'renamed';
}

/** What was typed, in the form a path needs. A file typed without its ending keeps the one it has. */
export function typedName(typed: string, current: string): string {
	const name = typed.trim().normalize('NFC');
	const endingIn = endingOf(current) ? endingOf : pictureEnding;
	const ending = endingIn(current);
	return ending && name && !endingIn(name) ? name + ending : name;
}

export function planFileMove(tree: ProjectTree, file: ProjectFileRef, path: string): RearrangePlan {
	const { documents, assets } = tree.contents;
	const current = [...documents, ...assets].find(({ id }) => id === file.id)?.path;
	const others = filePaths(tree.contents).filter((other) => other !== current);
	const problem = file.kind === 'document' ? documentPathProblem(path) : pathProblem(path);
	if (problem) return { status: 'refused', problem };
	if (!others.every((other) => pathsCanCoexist(path, other))) return { status: 'refused', problem: 'path-taken' };
	return { status: 'planned', moves: [{ ...file, path }], emptyFolders: withoutUsed(tree.emptyFolders, [path]) };
}

const withoutUsed = (folders: readonly string[], paths: readonly string[]) =>
	folders.filter((folder) => !paths.some((path) => isInFolder(path, folder)));

/** The files of a project in a folder. Null when others are there as well, or one is missing. */
export function listedInside(contents: ProjectContents, folder: string): PlannedMove[] | null {
	const inside: PlannedMove[] = [
		...contents.documents.map(({ id, path }) => ({ kind: 'document' as const, id, path })),
		...contents.assets.map(({ id, path }) => ({ kind: 'asset' as const, id, path })),
	].filter(({ path }) => isInFolder(path, folder));
	const missing = new Set<DocumentId | AssetId>(contents.missing);
	const holdsOthers = visibleUnlisted(contents).some((path) => isInFolder(path, folder));
	return holdsOthers || inside.some(({ id }) => missing.has(id)) ? null : inside;
}

/** A folder is only the names of its files, so moving it means moving each of them. */
export function planFolderMove(tree: ProjectTree, from: string, to: string): RearrangePlan {
	const { contents, emptyFolders } = tree;
	const problem = pathProblem(to);
	if (problem) return { status: 'refused', problem };
	if (isInFolder(to, from)) return { status: 'refused', problem: 'into-itself' };
	const inside = listedInside(contents, from);
	if (!inside) return { status: 'refused', problem: 'holds-other-files' };

	const moved = (path: string) => to + path.slice(from.length);
	const moves = inside.map((file) => ({ ...file, path: moved(file.path) }));
	const unusable = moves.map(({ path }) => pathProblem(path)).find((found) => found !== null);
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

/** The ending in the letters of the path. */
export const writtenEnding = (path: string) => path.slice(path.length - (endingOf(path) ?? '').length);

/** The name of a file without its ending. */
export const baseNameOf = (path: string) => nameOf(path).slice(0, nameOf(path).length - writtenEnding(path).length);

import { createHash, randomUUID } from 'node:crypto';
import { type FileHandle, lstat, mkdir, open, readdir, readFile, rename, rm, rmdir, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { RevisionToken } from '../../src/lib/workspace/identity.ts';
import { pathCollisionKey } from '../../src/lib/workspace/portable-path.ts';
import type { StorageRefusalReason } from '../../src/lib/workspace/storage.ts';
import {
	createTurns,
	HELPER_FOLDER_NAME,
	WorkspaceFileProblem,
	type WorkspaceFiles,
} from '../../src/lib/workspace/workspace-files.ts';

const REASONS: Readonly<Record<string, StorageRefusalReason>> = {
	ENOENT: 'missing',
	EEXIST: 'path-taken',
	ENOTDIR: 'path-taken',
	EISDIR: 'path-taken',
	ENOSPC: 'no-space',
	EDQUOT: 'no-space',
	EACCES: 'access-lost',
	EPERM: 'access-lost',
	EROFS: 'access-lost',
};

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code ?? '';

async function attempt<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (error instanceof WorkspaceFileProblem) throw error;
		throw new WorkspaceFileProblem(REASONS[codeOf(error)] ?? 'failed');
	}
}

const tokenOf = (modified: number, content: Uint8Array) =>
	`${modified}-${createHash('sha256').update(content).digest('hex').slice(0, 24)}` as RevisionToken;

/** The files of a workspace in a folder on this computer, through Node instead of a browser. */
export function createDiskFiles(root: string): WorkspaceFiles {
	/** Null when nothing is there. A link in a folder from somebody else could lead anywhere, so none is followed. */
	async function find(path: string) {
		const names = path.split('/');
		try {
			for (let depth = 1; depth < names.length; depth++)
				if ((await lstat(join(root, ...names.slice(0, depth)))).isSymbolicLink())
					throw new WorkspaceFileProblem('failed');
			const found = await lstat(join(root, path));
			if (found.isSymbolicLink()) throw new WorkspaceFileProblem('failed');
			return found;
		} catch (error) {
			if (codeOf(error) === 'ENOENT' || codeOf(error) === 'ENOTDIR') return null;
			throw error;
		}
	}

	const findFile = async (path: string) => {
		const found = await find(path);
		return found?.isFile() ? found : null;
	};

	async function revisionOf(path: string) {
		const found = await findFile(path);
		return found && tokenOf(found.mtimeMs, await readFile(join(root, path)));
	}

	async function requireStill(path: string, expected: RevisionToken) {
		const revision = await revisionOf(path);
		if (revision !== expected) throw new WorkspaceFileProblem(revision ? 'conflict' : 'missing');
	}

	async function folderFor(path: string) {
		const parents = dirname(path);
		if (parents === '.') return;
		await find(parents);
		await mkdir(join(root, parents), { recursive: true });
	}

	async function fill(file: FileHandle, content: Uint8Array, modified: number) {
		try {
			await file.writeFile(content);
			await file.utimes(modified / 1000, modified / 1000);
			await file.sync();
			return tokenOf((await file.stat()).mtimeMs, content);
		} finally {
			await file.close();
		}
	}

	async function create(path: string, content: Uint8Array) {
		await folderFor(path);
		const file = await open(join(root, path), 'wx');
		try {
			return await fill(file, content, Date.now());
		} catch (error) {
			await unlink(join(root, path));
			throw error;
		}
	}

	return {
		inTurn: createTurns(),

		read: (path, maxBytes) =>
			attempt(async () => {
				const found = await findFile(path);
				if (!found) return null;
				if (found.size > maxBytes) throw new WorkspaceFileProblem('too-large');
				const content = new Uint8Array(await readFile(join(root, path)));
				return { content, revision: tokenOf(found.mtimeMs, content) };
			}),

		bytes: (path) => attempt(async () => (await findFile(path))?.size ?? null),

		create: (path, content) => attempt(() => create(path, content)),

		replace: (path, content, expected) =>
			attempt(async () => {
				const before = await findFile(path);
				if (!before) {
					if (expected) throw new WorkspaceFileProblem('missing');
					return create(path, content);
				}
				const unfinished = join(root, `.unfinished-${randomUUID()}`);
				try {
					const later = Math.max(Date.now(), Math.floor(before.mtimeMs) + 1);
					const revision = await fill(await open(unfinished, 'wx'), content, later);
					if (expected) await requireStill(path, expected);
					await rename(unfinished, join(root, path));
					return revision;
				} catch (error) {
					await rm(unfinished, { force: true });
					throw error;
				}
			}),

		respell: (path, name) =>
			attempt(async () => {
				const target = path.slice(0, path.lastIndexOf('/') + 1) + name;
				if (pathCollisionKey(path) !== pathCollisionKey(target)) throw new WorkspaceFileProblem('failed');
				const revision = await revisionOf(path);
				if (!revision) throw new WorkspaceFileProblem('missing');
				await rename(join(root, path), join(root, target));
				return revision;
			}),

		remove: (path, expected) =>
			attempt(async () => {
				if (expected) await requireStill(path, expected);
				else if (!(await findFile(path))) throw new WorkspaceFileProblem('missing');
				await unlink(join(root, path));
			}),

		removeHelpers: (folder) =>
			attempt(async () => {
				if (!dirname(folder).split('/').includes(HELPER_FOLDER_NAME)) throw new WorkspaceFileProblem('failed');
				if (await find(folder)) await rm(join(root, folder), { recursive: true });
			}),

		removeEmptyFolder: (folder) =>
			attempt(async () => {
				if (!(await find(folder))) return;
				await rmdir(join(root, folder)).catch((error) => {
					if (codeOf(error) !== 'ENOTEMPTY') throw error;
				});
			}),

		list: (folder) =>
			attempt(async () => {
				const below = async (path: string): Promise<string[]> => {
					const entries = await readdir(join(root, path), { withFileTypes: true });
					const nested = entries
						.filter((entry) => entry.isDirectory() && entry.name !== HELPER_FOLDER_NAME)
						.map((entry) => below(`${path}/${entry.name}`));
					const files = entries.filter((entry) => entry.isFile()).map((entry) => `${path}/${entry.name}`);
					return [...files, ...(await Promise.all(nested)).flat()];
				};
				return (await find(folder))?.isDirectory() ? below(folder) : [];
			}),

		folders: (folder) =>
			attempt(async () => {
				if (!(await find(folder))?.isDirectory()) return [];
				const entries = await readdir(join(root, folder), { withFileTypes: true });
				return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
			}),
	};
}

import type { RevisionToken } from './identity.ts';
import { pathCollisionKey } from './portable-path.ts';
import { createTurns, HELPER_FOLDER_NAME, WorkspaceFileProblem, type WorkspaceFiles } from './workspace-files.ts';

/** A disk may record the time of a write up to this much late, so two quick writes could look like one. */
const CLOCK_STEP_MS = 10;
/** The half-written copy Chromium keeps beside a file until the write finishes. */
const UNFINISHED_COPY = /\.crswap$/i;

type MovableFile = FileSystemFileHandle & { move?: (name: string) => Promise<void> };

export const errorName = (error: unknown) =>
	error instanceof Error || error instanceof DOMException ? error.name : '';
const isAbsent = (error: unknown) => ['NotFoundError', 'TypeMismatchError'].includes(errorName(error));

function problemOf(error: unknown, stored: WorkspaceFileProblem['stored'] = 'unchanged'): WorkspaceFileProblem {
	if (error instanceof WorkspaceFileProblem)
		return stored === 'unknown' ? new WorkspaceFileProblem(error.reason, stored) : error;
	switch (errorName(error)) {
		case 'NotAllowedError':
		case 'SecurityError':
			return new WorkspaceFileProblem('access-lost', stored);
		case 'QuotaExceededError':
			return new WorkspaceFileProblem('no-space', stored);
		case 'NotFoundError':
			return new WorkspaceFileProblem('missing', stored);
		case 'TypeMismatchError':
			return new WorkspaceFileProblem('path-taken', stored);
		default:
			return new WorkspaceFileProblem('failed', stored);
	}
}

async function attempt<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		throw problemOf(error);
	}
}

async function orNull<T>(work: () => Promise<T>): Promise<T | null> {
	try {
		return await work();
	} catch (error) {
		if (isAbsent(error)) return null;
		throw error;
	}
}

async function tokenOf(file: File, content: Uint8Array): Promise<RevisionToken> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', content.slice()));
	const hash = Array.from(digest.subarray(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('');
	return `${String(file.lastModified).padStart(15, '0')}-${hash}` as RevisionToken;
}

const bytesOf = async (file: File) => new Uint8Array(await file.arrayBuffer());

async function pastTheTimeOf(file: File) {
	const wait = file.lastModified + CLOCK_STEP_MS - Date.now();
	if (wait > 0 && wait <= CLOCK_STEP_MS) await new Promise((done) => setTimeout(done, wait));
}

/** The files of a workspace in the folder a person chose. Files it was not asked for are listed by name, never opened. */
export function createFolderFiles(root: FileSystemDirectoryHandle, inTurn = createTurns()): WorkspaceFiles {
	const split = (path: string) => {
		const parts = path.split('/');
		return { parents: parts.slice(0, -1), name: parts[parts.length - 1] };
	};

	async function folderAt(parts: readonly string[], create = false) {
		let folder = root;
		for (const part of parts) folder = await folder.getDirectoryHandle(part, { create });
		return folder;
	}

	const fileAt = (path: string) =>
		orNull(async () => {
			const { parents, name } = split(path);
			return (await folderAt(parents)).getFileHandle(name);
		});

	const snapshotOf = (path: string) => orNull(async () => (await fileAt(path))?.getFile() ?? null);

	async function storedToken(handle: FileSystemFileHandle, content: Uint8Array) {
		try {
			const file = await handle.getFile();
			const revision = await tokenOf(file, await bytesOf(file));
			if (revision !== (await tokenOf(file, content))) throw new WorkspaceFileProblem('failed');
			return revision;
		} catch (error) {
			throw problemOf(error, 'unknown');
		}
	}

	async function requireStill(expected: RevisionToken, handle: FileSystemFileHandle) {
		const file = await handle.getFile();
		if ((await tokenOf(file, await bytesOf(file))) !== expected) throw new WorkspaceFileProblem('conflict');
		const now = await handle.getFile();
		if (now.lastModified !== file.lastModified || now.size !== file.size) throw new WorkspaceFileProblem('conflict');
	}

	async function write(handle: FileSystemFileHandle, content: Uint8Array, expected?: RevisionToken) {
		const stream = await handle.createWritable({
			keepExistingData: false,
			mode: 'exclusive',
		} as FileSystemCreateWritableOptions);
		try {
			await stream.write(content.slice());
			if (expected) await requireStill(expected, handle);
		} catch (error) {
			await stream.abort().catch(() => undefined);
			throw error;
		}
		try {
			await stream.close();
		} catch (error) {
			throw problemOf(error, 'unknown');
		}
		return storedToken(handle, content);
	}

	async function namesBelow(folder: FileSystemDirectoryHandle, prefix: string): Promise<string[]> {
		const found: string[] = [];
		for await (const [name, entry] of folder.entries()) {
			if (entry.kind === 'file' && !UNFINISHED_COPY.test(name)) found.push(prefix + name);
			if (entry.kind === 'directory' && name !== HELPER_FOLDER_NAME)
				found.push(...(await namesBelow(entry as FileSystemDirectoryHandle, `${prefix}${name}/`)));
		}
		return found;
	}

	const create: WorkspaceFiles['create'] = (path, content) =>
		attempt(async () => {
			const { parents, name } = split(path);
			const folder = await folderAt(parents, true);
			try {
				await folder.getFileHandle(name);
				throw new WorkspaceFileProblem('path-taken');
			} catch (error) {
				if (errorName(error) !== 'NotFoundError') throw error;
			}
			const handle = await folder.getFileHandle(name, { create: true });
			try {
				return await write(handle, content);
			} catch (error) {
				const problem = problemOf(error);
				if (problem.stored === 'unchanged') await folder.removeEntry(name).catch(() => undefined);
				throw problem;
			}
		});

	return {
		inTurn,

		read: (path, maxBytes) =>
			attempt(async () => {
				const file = await snapshotOf(path);
				if (!file) return null;
				if (file.size > maxBytes) throw new WorkspaceFileProblem('too-large');
				const content = await bytesOf(file);
				return { content, revision: await tokenOf(file, content) };
			}),

		bytes: (path) => attempt(async () => (await snapshotOf(path))?.size ?? null),

		create,

		replace: (path, content, expected) =>
			attempt(async () => {
				const handle = await fileAt(path);
				if (!handle && expected) throw new WorkspaceFileProblem('missing');
				if (!handle) return create(path, content);
				await pastTheTimeOf(await handle.getFile());
				return write(handle, content, expected);
			}),

		respell: (path, name) =>
			attempt(async () => {
				const handle = (await fileAt(path)) as MovableFile | null;
				if (!handle) throw new WorkspaceFileProblem('missing');
				const same = pathCollisionKey(handle.name) === pathCollisionKey(name);
				if (!same || !handle.move) throw new WorkspaceFileProblem('failed');
				const content = await bytesOf(await handle.getFile());
				await handle.move(name);
				return storedToken(handle, content);
			}),

		remove: (path, expected) =>
			attempt(async () => {
				const handle = expected && (await fileAt(path));
				if (handle) await requireStill(expected, handle);
				const { parents, name } = split(path);
				await (await folderAt(parents)).removeEntry(name);
			}),

		removeHelpers: (path) =>
			attempt(async () => {
				const { parents, name } = split(path);
				if (!parents.includes(HELPER_FOLDER_NAME)) throw new WorkspaceFileProblem('failed');
				await orNull(async () => (await folderAt(parents)).removeEntry(name, { recursive: true }));
			}),

		removeEmptyFolder: (path) =>
			attempt(async () => {
				const { parents, name } = split(path);
				try {
					await (await folderAt(parents)).removeEntry(name);
				} catch (error) {
					if (errorName(error) !== 'InvalidModificationError' && !isAbsent(error)) throw error;
				}
			}),

		list: (path) =>
			attempt(async () => {
				const folder = await orNull(() => folderAt(path.split('/')));
				return folder ? namesBelow(folder, `${path}/`) : [];
			}),

		folders: (path) =>
			attempt(async () => {
				const folder = await orNull(() => folderAt(path.split('/')));
				if (!folder) return [];
				const names: string[] = [];
				for await (const [name, entry] of folder.entries()) if (entry.kind === 'directory') names.push(name);
				return names;
			}),
	};
}

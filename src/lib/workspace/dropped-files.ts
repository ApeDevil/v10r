import type { LooseFile } from './loose-files.ts';
import { MAX_PROJECT_ENTRIES } from './manifest.ts';
import { isBookkeeping, isProgramFolder } from './program-folders.ts';

const fileOf = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject));

/** A browser gives the entries of a folder in portions, and an empty one at the end. */
async function entriesOf(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
	const reader = folder.createReader();
	const entries: FileSystemEntry[] = [];
	for (;;) {
		const portion = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
		if (portion.length === 0) return entries;
		entries.push(...portion);
	}
}

class TooManyFiles extends Error {}

/**
 * Everything that was dropped or pasted, with the files of dropped folders. Null when it is more than a project can hold.
 * Has to run directly in the event, because the browser empties `transfer` right after it.
 */
export async function droppedFiles(transfer: DataTransfer): Promise<LooseFile[] | null> {
	const entries = [...transfer.items].flatMap((item) => item.webkitGetAsEntry?.() ?? []);
	const loose = [...transfer.files].map((file) => ({ file, path: file.name }));
	if (!entries.some(({ isDirectory }) => isDirectory)) return loose;

	const found: LooseFile[] = [];
	async function collect(entry: FileSystemEntry, folder: string) {
		if (found.length > MAX_PROJECT_ENTRIES) throw new TooManyFiles();
		const path = folder + entry.name;
		if (entry.isDirectory) {
			if (isProgramFolder(entry.name)) return;
			for (const inside of await entriesOf(entry as FileSystemDirectoryEntry)) await collect(inside, `${path}/`);
		} else if (!folder || !isBookkeeping(entry.name))
			found.push({ file: await fileOf(entry as FileSystemFileEntry), path });
	}
	try {
		for (const entry of entries) await collect(entry, '');
		return found;
	} catch (error) {
		if (error instanceof TooManyFiles) return null;
		throw error;
	}
}

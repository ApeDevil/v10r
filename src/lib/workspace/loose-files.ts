import { decodeDocumentText, encodeDocumentText } from './document-text.ts';
import {
	type AssetId,
	type DocumentId,
	type DocumentRef,
	newAssetId,
	newDocumentId,
	type ProjectId,
} from './identity.ts';
import { pictureEnding } from './pictures.ts';
import { documentPathProblem, pathProblem } from './portable-path.ts';
import type { StorageAnswer, StorageRefusalReason, WorkspaceStorage } from './storage.ts';

/** `path` begins with the names of the folders it was dropped in, if any. */
export interface LooseFile {
	file: File;
	path: string;
}

export type ImportedFile =
	| { kind: 'document'; id: DocumentId; path: string }
	| { kind: 'asset'; id: AssetId; path: string };

export interface RefusedFile {
	name: string;
	reason: StorageRefusalReason;
}

export interface ImportedFiles {
	imported: readonly ImportedFile[];
	refused: readonly RefusedFile[];
}

/** Copies documents and pictures into a project. The files themselves are only read. */
export async function importFiles(
	storage: Pick<WorkspaceStorage, 'capabilities' | 'createDocument' | 'addAsset'>,
	project: ProjectId,
	files: readonly LooseFile[],
	{
		placeOf = (path) => path.normalize('NFC'),
		onProgress,
	}: { placeOf?: (path: string) => string; onProgress?: (done: number) => void } = {},
): Promise<ImportedFiles> {
	const { maxDocumentBytes, maxAssetBytes } = storage.capabilities;
	const imported: ImportedFile[] = [];
	const refused: RefusedFile[] = [];

	async function take({ file, path: given }: LooseFile): Promise<StorageRefusalReason | null> {
		const path = placeOf(given);
		const isPicture = pictureEnding(path) !== null;
		if (isPicture ? pathProblem(path) : documentPathProblem(path)) return 'invalid-path';
		if (file.size > (isPicture ? maxAssetBytes : maxDocumentBytes)) return 'too-large';
		const content = await file.arrayBuffer().then(
			(bytes) => new Uint8Array(bytes),
			() => null,
		);
		if (!content) return 'failed';
		if (isPicture) {
			const id = newAssetId();
			const answer = await storage.addAsset(project, { id, path }, content);
			if (answer.status === 'refused') return answer.reason;
			imported.push({ kind: 'asset', id, path });
			return null;
		}
		const text = decodeDocumentText(content);
		if (text === null) return 'invalid-content';
		const id = newDocumentId();
		const answer = await storage.createDocument(project, { id, path }, text);
		if (answer.status === 'refused') return answer.reason;
		imported.push({ kind: 'document', id, path });
		return null;
	}

	for (const [at, file] of files.entries()) {
		const reason = await take(file);
		if (reason) refused.push({ name: file.path, reason });
		onProgress?.(at + 1);
	}
	return { imported, refused };
}

/** The stored text of one document as a file of its own, for a download. */
export async function documentFile(
	storage: Pick<WorkspaceStorage, 'openProject' | 'readDocument'>,
	ref: DocumentRef,
): Promise<StorageAnswer<File>> {
	const opened = await storage.openProject(ref.project);
	if (opened.status === 'refused') return opened;
	const read = await storage.readDocument(ref);
	if (read.status === 'refused') return read;
	const path = opened.value.documents.find(({ id }) => id === ref.document)?.path;
	const content = encodeDocumentText(read.value.content);
	if (!path || !content) return { status: 'refused', reason: 'missing', stored: 'unchanged' };
	return { status: 'done', value: new File([content], path.slice(path.lastIndexOf('/') + 1)) };
}

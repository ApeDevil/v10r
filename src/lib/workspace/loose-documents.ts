import { decodeDocumentText, encodeDocumentText } from './document-text.ts';
import { type DocumentId, type DocumentRef, newDocumentId, type ProjectId } from './identity.ts';
import { documentPathProblem } from './portable-path.ts';
import type { StorageAnswer, StorageRefusalReason, WorkspaceStorage } from './storage.ts';

export interface ImportedDocuments {
	imported: readonly { id: DocumentId; path: string }[];
	refused: readonly { name: string; reason: StorageRefusalReason }[];
}

/** Copies chosen files into a project. The files themselves are only read. */
export async function importDocuments(
	storage: Pick<WorkspaceStorage, 'capabilities' | 'createDocument'>,
	project: ProjectId,
	files: Iterable<File>,
	placeOf: (name: string) => string = (name) => name.normalize('NFC'),
): Promise<ImportedDocuments> {
	const imported: { id: DocumentId; path: string }[] = [];
	const refused: { name: string; reason: StorageRefusalReason }[] = [];
	for (const file of files) {
		const entry = { id: newDocumentId(), path: placeOf(file.name) };
		const refuse = (reason: StorageRefusalReason) => refused.push({ name: file.name, reason });
		if (documentPathProblem(entry.path)) refuse('invalid-path');
		else if (file.size > storage.capabilities.maxDocumentBytes) refuse('too-large');
		else {
			const bytes = await file.arrayBuffer().catch(() => null);
			const content = bytes && decodeDocumentText(new Uint8Array(bytes));
			if (content === null) refuse(bytes ? 'invalid-content' : 'failed');
			else {
				const answer = await storage.createDocument(project, entry, content);
				if (answer.status === 'done') imported.push(entry);
				else refuse(answer.reason);
			}
		}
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

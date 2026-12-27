import { BACKUP_FORMAT, BACKUP_MANIFEST_NAME, type BackupFileEntry, type BackupManifest } from './backup-manifest.ts';
import { encodeDocumentText } from './document-text.ts';
import { contentSha256 } from './file-storage.ts';
import type { AssetId, DocumentId, ProjectId } from './identity.ts';
import type { JobProgress } from './index-project.ts';
import { MAX_MANIFEST_CHARACTERS, manifestText, PROJECT_FORMAT, type ProjectManifest } from './manifest.ts';
import { PROJECT_MANIFEST_NAME, projectFolderName } from './portable-path.ts';
import type { StorageAnswer, StorageRefusalReason, WorkspaceStorage } from './storage.ts';
import { createStoredZip, ZipProblemError } from './stored-zip.ts';
import { PROJECTS_FOLDER_NAME } from './workspace-files.ts';

export interface BackupLimits {
	files: number;
	bytes: number;
	fileBytes: number;
}

/** Below 4 GB and 65,535 files, where a ZIP needs a form that some programs cannot open. */
export const BACKUP_LIMITS: BackupLimits = { files: 60_000, bytes: 2_000_000_000, fileBytes: 100_000_000 };

export interface LeftOutFile {
	project: ProjectId;
	id: DocumentId | AssetId;
	path: string;
	reason: 'missing' | 'damaged' | 'too-large';
}

export interface CreatedBackup {
	status: 'created';
	file: Blob;
	projects: number;
	documents: number;
	assets: number;
	leftOut: readonly LeftOutFile[];
	/** Damaged, duplicate or in a newer format. */
	projectsLeftOut: number;
	/** Files in the project folders that belong to no project. They are not opened, so not included. */
	unlisted: number;
	/** Kept unsaved texts. Only what was saved is included. */
	unsavedTexts: number;
}

export type BackupCreation =
	| CreatedBackup
	| { status: 'refused'; reason: StorageRefusalReason }
	| { status: 'cancelled' };

export interface BackupRequest {
	storage: Pick<
		WorkspaceStorage,
		'capabilities' | 'projects' | 'openProject' | 'readDocument' | 'readAsset' | 'recoveryCopies'
	>;
	/** All projects when left out. */
	projects?: readonly ProjectId[];
	limits?: BackupLimits;
	signal?: AbortSignal;
	onProgress?: (progress: JobProgress) => void;
	now?: Date;
}

class Refused extends Error {
	readonly reason: StorageRefusalReason;
	constructor(reason: StorageRefusalReason) {
		super(reason);
		this.reason = reason;
	}
}

function acceptedValue<T>(answer: StorageAnswer<T>): T {
	if (answer.status === 'refused') throw new Refused(answer.reason);
	return answer.value;
}

const isLeftOut = (reason: StorageRefusalReason): reason is LeftOutFile['reason'] =>
	reason === 'missing' || reason === 'damaged' || reason === 'too-large';

/** One file with the stored state of every project, readable without the storage it came from. Changes nothing. */
export async function createBackup(request: BackupRequest): Promise<BackupCreation> {
	const { storage, limits = BACKUP_LIMITS, signal, onProgress, now = new Date() } = request;
	const zip = createStoredZip(now);
	const files: BackupFileEntry[] = [];
	const leftOut: LeftOutFile[] = [];
	const listed: BackupManifest['projects'] = [];
	const counted = { documents: 0, assets: 0, unlisted: 0, unsavedTexts: 0 };
	let bytes = 0;

	async function include(path: string, content: Uint8Array) {
		bytes += content.length;
		if (bytes > limits.bytes || files.length >= limits.files) throw new Refused('too-large');
		zip.add(path, content);
		files.push({ path, bytes: content.length, sha256: await contentSha256(content) });
	}

	async function work(): Promise<BackupCreation> {
		const summaries = acceptedValue(await storage.projects());
		const wanted = summaries.filter((summary) =>
			request.projects ? 'id' in summary && request.projects.includes(summary.id) : true,
		);
		const ready = wanted.flatMap((summary) => (summary.state === 'ready' ? [summary.id] : []));
		if (request.projects?.some((id) => !ready.includes(id))) throw new Refused('missing');
		const opened = [];
		for (const id of ready) opened.push(acceptedValue(await storage.openProject(id)));
		const total = opened.reduce((sum, { documents, assets }) => sum + documents.length + assets.length, 0);
		let done = 0;

		for (const project of opened) {
			const { id, name, documents, assets, unlisted } = project;
			const folder = projectFolderName(
				name,
				listed.map((earlier) => earlier.folder),
			);
			const root = `${PROJECTS_FOLDER_NAME}/${folder}`;
			const manifest: ProjectManifest = {
				kind: 'portable-project',
				format: PROJECT_FORMAT,
				id,
				name,
				documents: [],
				assets: [],
			};

			async function take<Entry extends { id: DocumentId | AssetId; path: string }>(
				entry: Entry,
				read: (entry: Entry) => Promise<StorageAnswer<Uint8Array>>,
				taken: Entry[],
			) {
				signal?.throwIfAborted();
				const answer = await read(entry);
				const reason =
					answer.status === 'refused' ? answer.reason : answer.value.length > limits.fileBytes ? 'too-large' : null;
				if (reason === null) {
					await include(`${root}/${entry.path}`, acceptedValue(answer));
					taken.push(entry);
				} else if (isLeftOut(reason)) leftOut.push({ project: id, id: entry.id, path: entry.path, reason });
				else throw new Refused(reason);
				onProgress?.({ done: ++done, total });
			}

			const readText = async (document: DocumentId): Promise<StorageAnswer<Uint8Array>> => {
				const answer = await storage.readDocument({ project: id, document });
				if (answer.status === 'refused') return answer;
				const content = encodeDocumentText(answer.value.content);
				return content
					? { status: 'done', value: content }
					: { status: 'refused', reason: 'damaged', stored: 'unchanged' };
			};
			const before = leftOut.length;
			for (const entry of documents) await take(entry, (document) => readText(document.id), manifest.documents);
			for (const entry of assets) await take(entry, (asset) => storage.readAsset(id, asset.id), manifest.assets);
			await include(`${root}/${PROJECT_MANIFEST_NAME}`, new TextEncoder().encode(manifestText(manifest)));
			listed.push({ folder, leftOut: leftOut.length - before });
			counted.documents += manifest.documents.length;
			counted.assets += manifest.assets.length;
			counted.unlisted += unlisted.length;
			if (storage.capabilities.operations.has('keep-recovery')) {
				const { copies, damaged } = acceptedValue(await storage.recoveryCopies(id));
				counted.unsavedTexts += copies.length + damaged;
			}
		}

		const projectsLeftOut = wanted.length - ready.length;
		const manifest = manifestText({
			kind: 'portable-backup',
			format: BACKUP_FORMAT,
			createdAt: now.toISOString(),
			projects: listed,
			projectsLeftOut,
			files,
		});
		if (manifest.length > MAX_MANIFEST_CHARACTERS) throw new Refused('too-large');
		zip.add(BACKUP_MANIFEST_NAME, new TextEncoder().encode(manifest));
		signal?.throwIfAborted();
		return { status: 'created', file: zip.finish(), projects: listed.length, leftOut, projectsLeftOut, ...counted };
	}

	try {
		return await work();
	} catch (error) {
		if (signal?.aborted) return { status: 'cancelled' };
		if (error instanceof Refused) return { status: 'refused', reason: error.reason };
		if (error instanceof ZipProblemError) return { status: 'refused', reason: 'too-large' };
		throw error;
	}
}

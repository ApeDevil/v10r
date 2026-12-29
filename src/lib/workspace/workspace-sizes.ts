import { BACKUP_LIMITS } from './create-backup.ts';
import type { ProjectId } from './identity.ts';
import type { ProjectFileSize, StorageRefusal, WorkspaceStorage } from './storage.ts';

export const LARGE_FILE_BYTES = 1_000_000;
const LARGE_FILES_SHOWN = 20;

export interface LargeFile extends ProjectFileSize {
	project: ProjectId;
	projectName: string;
	bytes: number;
	/** A document over the size this workspace opens. */
	opensHere: boolean;
	inBackups: boolean;
}

export interface ProjectUse {
	id: ProjectId;
	name: string;
	documents: number;
	assets: number;
	unlisted: number;
	/** Of the files above. */
	bytes: number;
	helperBytes: number;
}

export interface WorkspaceSizes {
	status: 'measured';
	/** Largest first. */
	projects: readonly ProjectUse[];
	/** Damaged, copied twice, in a newer format, or gone while it was measured. */
	projectsNotMeasured: number;
	bytes: number;
	/** The largest of the files over `LARGE_FILE_BYTES`. */
	largeFiles: readonly LargeFile[];
	largeFilesFound: number;
}

const sum = (sizes: readonly number[]) => sizes.reduce((total, size) => total + size, 0);

/** Asks the storage for names and sizes. No content is read and nothing is changed. */
export async function measureWorkspace(
	storage: Pick<WorkspaceStorage, 'capabilities' | 'projects' | 'measureProject'>,
): Promise<WorkspaceSizes | StorageRefusal> {
	const { maxDocumentBytes, maxAssetBytes } = storage.capabilities;
	const readable = { document: maxDocumentBytes, asset: maxAssetBytes, unlisted: 0 };
	const listed = await storage.projects();
	if (listed.status === 'refused') return listed;
	const projects: ProjectUse[] = [];
	const large: LargeFile[] = [];
	for (const project of listed.value) {
		if (project.state !== 'ready') continue;
		const { id, name } = project;
		const measured = await storage.measureProject(id);
		if (measured.status === 'refused' && measured.reason === 'access-lost') return measured;
		if (measured.status === 'refused') continue;
		const { files, helperBytes } = measured.value;
		const count = (kind: ProjectFileSize['kind']) => files.filter((file) => file.kind === kind).length;
		projects.push({
			id,
			name,
			documents: count('document'),
			assets: count('asset'),
			unlisted: count('unlisted'),
			bytes: sum(files.map(({ bytes }) => bytes ?? 0)),
			helperBytes,
		});
		for (const { kind, path, bytes } of files) {
			if (bytes === null || bytes < LARGE_FILE_BYTES) continue;
			large.push({
				project: id,
				projectName: name,
				kind,
				path,
				bytes,
				opensHere: kind !== 'document' || bytes <= maxDocumentBytes,
				inBackups: bytes <= Math.min(readable[kind], BACKUP_LIMITS.fileBytes),
			});
		}
	}
	return {
		status: 'measured',
		projects: projects.sort((a, b) => b.bytes + b.helperBytes - a.bytes - a.helperBytes),
		projectsNotMeasured: listed.value.length - projects.length,
		bytes: sum(projects.map(({ bytes, helperBytes }) => bytes + helperBytes)),
		largeFiles: large.sort((a, b) => b.bytes - a.bytes).slice(0, LARGE_FILES_SHOWN),
		largeFilesFound: large.length,
	};
}

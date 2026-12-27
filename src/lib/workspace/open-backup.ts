import {
	BACKUP_MANIFEST_NAME,
	type BackupFileEntry,
	type BackupManifest,
	parseBackupManifest,
} from './backup-manifest.ts';
import { BACKUP_LIMITS, type BackupLimits } from './create-backup.ts';
import { decodeDocumentText } from './document-text.ts';
import { contentSha256 } from './file-storage.ts';
import { newProjectId, type ProjectId } from './identity.ts';
import type { JobProgress } from './index-project.ts';
import {
	MAX_MANIFEST_CHARACTERS,
	type ManifestProblem,
	type ParsedManifest,
	type ProjectManifest,
	parseProjectManifest,
} from './manifest.ts';
import { PROJECT_MANIFEST_NAME, pathCollisionKey, pathProblem } from './portable-path.ts';
import type { PlacedFile, StorageRefusalReason, WholeProject, WorkspaceStorage } from './storage.ts';
import { readStoredZip, type ZipProblem, ZipProblemError } from './stored-zip.ts';
import { PROJECTS_FOLDER_NAME } from './workspace-files.ts';

export type BackupProblem =
	/** No backup of a portable workspace. */
	| 'not-a-backup'
	/** Incomplete, or changed since it was made. */
	| 'damaged'
	/** Unpacked and packed again by another program. */
	| 'repacked'
	| 'unsafe-path'
	| 'too-large'
	| 'newer-format';

export interface BackedUpProject {
	project: WholeProject;
	bytes: number;
	leftOut: number;
}

/** Every file in it was read and matches its digest. That shows it is whole, not who made it. */
export interface Backup {
	createdAt: Date;
	projects: readonly BackedUpProject[];
	projectsLeftOut: number;
}

export type BackupOpening =
	| { status: 'opened'; backup: Backup }
	| { status: 'refused'; problem: BackupProblem }
	| { status: 'cancelled' };

export interface OpeningOptions {
	limits?: BackupLimits;
	signal?: AbortSignal;
	onProgress?: (progress: JobProgress) => void;
}

class Refused extends Error {
	readonly problem: BackupProblem;
	constructor(problem: BackupProblem) {
		super(problem);
		this.problem = problem;
	}
}

const ZIP_PROBLEMS: Record<ZipProblem, BackupProblem> = {
	'not-a-zip': 'not-a-backup',
	damaged: 'damaged',
	repacked: 'repacked',
	'too-large': 'too-large',
};

const problemOf = (problem: ManifestProblem): BackupProblem =>
	problem === 'too-large' || problem === 'newer-format' ? problem : 'damaged';

function isSafeBackupPath(path: string): boolean {
	if (path === BACKUP_MANIFEST_NAME) return true;
	const [projects, folder, ...rest] = path.split('/');
	const inside = rest.join('/');
	return (
		projects === PROJECTS_FOLDER_NAME &&
		pathProblem(`${projects}/${folder}`) === null &&
		(inside === PROJECT_MANIFEST_NAME || pathProblem(inside) === null)
	);
}

async function readParsed<T>(file: Blob, parse: (text: string) => ParsedManifest<T>): Promise<T> {
	if (file.size > MAX_MANIFEST_CHARACTERS * 3) throw new Refused('too-large');
	const parsed = parse(decodeDocumentText(new Uint8Array(await file.arrayBuffer())) ?? '');
	if (!parsed.ok) throw new Refused(problemOf(parsed.problem));
	return parsed.manifest;
}

/** The project's own list and the list of the backup have to name the same files. */
function matchProject(manifest: ProjectManifest, found: ReadonlyMap<string, FoundFile>): WholeProject {
	const placed = <Id>({ id, path }: { id: Id; path: string }): PlacedFile<Id> => {
		const file = found.get(path);
		if (!file) throw new Refused('damaged');
		return { id, path, content: file.content, sha256: file.entry.sha256 };
	};
	if (manifest.documents.length + manifest.assets.length !== found.size) throw new Refused('damaged');
	for (const { path, bytes, sha256 } of manifest.assets) {
		const entry = found.get(path)?.entry;
		if (entry?.bytes !== bytes || entry.sha256 !== sha256) throw new Refused('damaged');
	}
	const { id, name, documents, assets } = manifest;
	return { id, name, documents: documents.map(placed), assets: assets.map(placed) };
}

interface FoundFile {
	entry: BackupFileEntry;
	content: Blob;
}

/** Reads and checks a file a person chose, as untrusted input. Changes nothing and leaves the file where it is. */
export async function openBackup(file: Blob, options: OpeningOptions = {}): Promise<BackupOpening> {
	const { limits = BACKUP_LIMITS, signal, onProgress } = options;

	async function checkFiles(entries: BackupManifest['files'], inZip: ReadonlyMap<string, Blob>) {
		if (entries.length !== inZip.size - 1) throw new Refused('damaged');
		const checked = new Map<string, FoundFile>();
		for (const entry of entries) {
			signal?.throwIfAborted();
			const content = inZip.get(entry.path);
			if (!content || entry.path === BACKUP_MANIFEST_NAME || checked.has(entry.path) || content.size !== entry.bytes)
				throw new Refused('damaged');
			if ((await contentSha256(new Uint8Array(await content.arrayBuffer()))) !== entry.sha256)
				throw new Refused('damaged');
			checked.set(entry.path, { entry, content });
			onProgress?.({ done: checked.size, total: entries.length });
		}
		return checked;
	}

	async function work(): Promise<Backup> {
		if (file.size > limits.bytes + MAX_MANIFEST_CHARACTERS * 3) throw new Refused('too-large');
		const inZip = await readStoredZip(file, limits.files + 1);
		const packed = inZip.get(BACKUP_MANIFEST_NAME);
		if (!packed) throw new Refused('not-a-backup');
		if (![...inZip.keys()].every(isSafeBackupPath)) throw new Refused('unsafe-path');
		if ([...inZip].some(([path, { size }]) => path !== BACKUP_MANIFEST_NAME && size > limits.fileBytes))
			throw new Refused('too-large');
		const manifest = await readParsed(packed, parseBackupManifest);
		const folders = new Set(manifest.projects.map(({ folder }) => pathCollisionKey(folder)));
		if (folders.size !== manifest.projects.length) throw new Refused('damaged');

		const checked = await checkFiles(manifest.files, inZip);
		const byFolder = new Map<string, Map<string, FoundFile>>();
		for (const [path, found] of checked) {
			const [, folder, ...rest] = path.split('/');
			const inFolder = byFolder.get(folder) ?? new Map<string, FoundFile>();
			byFolder.set(folder, inFolder.set(rest.join('/'), found));
		}
		if (byFolder.size !== manifest.projects.length) throw new Refused('damaged');

		const projects: BackedUpProject[] = [];
		for (const { folder, leftOut } of manifest.projects) {
			const found = byFolder.get(folder);
			const list = found?.get(PROJECT_MANIFEST_NAME);
			if (!found || !list) throw new Refused('damaged');
			found.delete(PROJECT_MANIFEST_NAME);
			const project = matchProject(await readParsed(list.content, parseProjectManifest), found);
			const bytes = [...found.values()].reduce((sum, { entry }) => sum + entry.bytes, 0);
			projects.push({ project, bytes, leftOut });
		}
		if (new Set(projects.map(({ project }) => project.id)).size !== projects.length) throw new Refused('damaged');
		return { createdAt: new Date(manifest.createdAt), projects, projectsLeftOut: manifest.projectsLeftOut };
	}

	try {
		return { status: 'opened', backup: await work() };
	} catch (error) {
		if (signal?.aborted) return { status: 'cancelled' };
		if (error instanceof Refused) return { status: 'refused', problem: error.problem };
		if (error instanceof ZipProblemError) return { status: 'refused', problem: ZIP_PROBLEMS[error.problem] };
		if (error instanceof DOMException) return { status: 'refused', problem: 'damaged' };
		throw error;
	}
}

export type RestoreOutcome =
	| { status: 'restored'; project: ProjectId }
	| { status: 'refused'; reason: StorageRefusalReason; stored: 'unchanged' | 'unknown' }
	| { status: 'cancelled' };

export interface RestoreRequest {
	project: WholeProject;
	storage: Pick<WorkspaceStorage, 'placeProject'>;
	/** Restores it as another project beside the one it came from. Its documents keep their identities. */
	separateAs?: string;
	signal?: AbortSignal;
	onProgress?: (progress: JobProgress) => void;
}

/** Adds the project as a new one. A project that is already there is never merged with it or replaced: `identity-taken`. */
export async function restoreFromBackup(request: RestoreRequest): Promise<RestoreOutcome> {
	const { project, storage, separateAs, signal, onProgress } = request;
	const total = project.documents.length + project.assets.length;
	const placed = separateAs === undefined ? project : { ...project, id: newProjectId(), name: separateAs };
	const answer = await storage.placeProject(placed, {
		signal,
		onPlaced: (done) => onProgress?.({ done, total }),
	});
	if (answer.status === 'refused') return answer;
	return answer.value === null ? { status: 'cancelled' } : { status: 'restored', project: answer.value };
}

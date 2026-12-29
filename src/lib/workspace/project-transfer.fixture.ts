import { createWorkspaceIn, openWorkspaceFolder } from './folder-connection.ts';
import { newAssetId, newDocumentId, newProjectId, newWorkspaceId, type ProjectId } from './identity.ts';
import { createManagedReference } from './managed-reference.ts';
import { connectManagedStorage } from './managed-storage.ts';
import {
	consentToTransfer,
	prepareTransfer,
	type TransferProgress,
	type TransferRequest,
	UNKNOWN_DISK_SPACE,
} from './project-transfer.ts';
import { createResourceAccount } from './resource-account.ts';
import type { WorkspaceStorage } from './storage.ts';
import { accepted } from './storage-answers.fixture.ts';

interface ProjectSize {
	documents: number;
	drafts: number;
}

async function fill(storage: WorkspaceStorage, { documents, drafts }: ProjectSize): Promise<ProjectId> {
	const project = newProjectId();
	accepted(await storage.createProject({ id: project, name: 'Plans' }));
	for (let at = 0; at < documents; at++) {
		const ref = { project, document: newDocumentId() };
		const entry = { id: ref.document, path: `notes/${at}.md` };
		let revision = accepted(await storage.createDocument(project, entry, `\uFEFFGrüße ${at}, 日本語\r\n`));
		for (let draft = 1; draft <= drafts; draft++)
			revision = accepted(await storage.saveDocument(ref, `${at}, draft ${draft}`, revision));
	}
	const pixels = crypto.getRandomValues(new Uint8Array(50_000));
	accepted(await storage.addAsset(project, { id: newAssetId(), path: 'images/noise.png' }, pixels));
	return project;
}

/** All of a project as a person would see it, each text with its earlier ones, newest first. */
export async function everythingIn(storage: WorkspaceStorage, project: ProjectId) {
	const { name, documents, assets, missing, unlisted } = accepted(await storage.openProject(project));
	const texts: Record<string, string[]> = {};
	for (const { id, path } of documents) {
		const ref = { project, document: id };
		texts[path] = [accepted(await storage.readDocument(ref)).content];
		for (const { revision } of accepted(await storage.earlierRevisions(ref)))
			texts[path].push(accepted(await storage.readRevision(ref, revision)));
	}
	const pictures: Record<string, number[]> = {};
	for (const { id, path } of assets) pictures[path] = [...accepted(await storage.readAsset(project, id))];
	return { name, documents, assets, missing, unlisted, texts, pictures };
}

/** A workspace in `folder` beside an example service in memory, for a browser test. */
export async function openTransferWorkbench(folder: FileSystemDirectoryHandle) {
	const created = await createWorkspaceIn(folder, 'Mine');
	const connection = created.status === 'already-a-workspace' ? await openWorkspaceFolder(folder) : created;
	if (connection.status !== 'connected') throw new Error(connection.status);
	const { storage } = connection;
	const account = createResourceAccount({
		plans: [
			{ resource: 'storage-bytes', included: 10_000_000, resets: 'never', basis: 'example', usedBasis: 'measured' },
		],
	});
	const managed = await connectManagedStorage(createManagedReference({ workspace: newWorkspaceId(), account }));
	const device = { kind: 'device' as const, name: 'Folder', storage, allowances: async () => UNKNOWN_DISK_SPACE };
	const service = {
		kind: 'service' as const,
		name: 'Example service',
		storage: managed.storage,
		allowances: managed.usage,
	};
	return {
		fillFolder: (size: ProjectSize) => fill(storage, size),
		fillService: (size: ProjectSize) => fill(managed.storage, size),
		everythingInFolder: (project: ProjectId) => everythingIn(storage, project),
		projectsInFolder: async () => accepted(await storage.projects()).length,
		async copy(
			direction: 'to-service' | 'to-folder',
			project: ProjectId,
			separateAs?: string,
			onProgress?: (progress: TransferProgress) => void,
		) {
			const ends = direction === 'to-service' ? { from: device, to: service } : { from: service, to: device };
			const request: TransferRequest = { project, separateAs, ...ends };
			const prepared = await prepareTransfer(request);
			if (prepared.status !== 'prepared') return prepared;
			return prepared.run(consentToTransfer(prepared.disclosure), { onProgress });
		},
	};
}

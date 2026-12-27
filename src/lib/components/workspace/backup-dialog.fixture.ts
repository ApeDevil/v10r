import { mount } from 'svelte';
import { createWorkspaceIn } from '#lib/workspace/folder-connection.ts';
import { createFolderStorage } from '#lib/workspace/folder-storage.ts';
import { newDocumentId, newProjectId } from '#lib/workspace/identity.ts';
import BackupDialogFixture from './BackupDialogFixture.svelte';

/** Puts the dialog on any page of the dev server, until the Desk offers it. With a folder it makes a workspace there. */
export async function openBackupDialog(locale: string, folder: FileSystemDirectoryHandle | null) {
	const target = document.body.insertBefore(document.createElement('div'), document.body.firstChild);
	const connection = folder && (await createWorkspaceIn(folder));
	const storage =
		connection?.status === 'connected' ? createFolderStorage(connection.folder, connection.workspace) : null;
	const fixture = mount(BackupDialogFixture, {
		target,
		props: { locale, initialPlace: storage && { kind: 'folder', storage } },
	});

	const storageNow = () => {
		const place = fixture.currentPlace();
		return place?.kind === 'tab' ? place.tab.storage : (place?.storage ?? null);
	};
	return {
		async addProject(name: string, texts: Record<string, string>) {
			const id = newProjectId();
			await storageNow()?.createProject({ id, name });
			for (const [path, text] of Object.entries(texts))
				await storageNow()?.createDocument(id, { id: newDocumentId(), path }, text);
		},
		async texts() {
			const found: Record<string, string> = {};
			const projects = await storageNow()?.projects();
			for (const project of projects?.status === 'done' ? projects.value : []) {
				if (project.state !== 'ready') continue;
				const contents = await storageNow()?.openProject(project.id);
				for (const { id, path } of contents?.status === 'done' ? contents.value.documents : []) {
					const read = await storageNow()?.readDocument({ project: project.id, document: id });
					found[`${project.name}/${path}`] = read?.status === 'done' ? read.value.content : '(refused)';
				}
			}
			return found;
		},
	};
}

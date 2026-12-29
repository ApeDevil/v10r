import { describe, expect, it } from 'vitest';
import { createFolderFiles } from './folder-files.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { newDocumentId, newProjectId, newWorkspaceId } from './identity.ts';
import { noteLastOpened, readLastOpened } from './last-opened.ts';

const workspace = newWorkspaceId();
const inWorkspace = () => {
	const disk = new PretendDisk();
	disk.put(
		'Work/workspace.json',
		JSON.stringify({ kind: 'portable-workspace', format: 2, id: workspace, name: 'Work' }),
	);
	return { disk, files: createFolderFiles(disk.folder('Work')) };
};

describe('the documents that were open last', () => {
	it('are kept in the workspace, the newest twenty', async () => {
		const { files } = inWorkspace();
		const project = newProjectId();
		const documents = Array.from({ length: 25 }, newDocumentId);
		expect(await readLastOpened(files)).toBeNull();
		await noteLastOpened(files, workspace, { project, documents });
		expect(await readLastOpened(files)).toEqual({ project, documents: documents.slice(5) });
	});

	it('are not written into another workspace, and a damaged note counts as none', async () => {
		const { files, disk } = inWorkspace();
		await noteLastOpened(files, newWorkspaceId(), { project: newProjectId(), documents: [] });
		expect(Object.keys(disk.contents())).toEqual(['Work/workspace.json']);
		disk.put('Work/.workspace/last-opened.json', '{');
		expect(await readLastOpened(files)).toBeNull();
	});
});

import { expect, it } from 'vitest';
import { createWorkspaceIn } from './folder-connection.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { newAssetId, newDocumentId, newProjectId, newWorkspaceId } from './identity.ts';
import { createMemoryStorage } from './memory-storage.ts';
import { accepted } from './storage-answers.fixture.ts';
import { LARGE_FILE_BYTES, measureWorkspace } from './workspace-sizes.ts';

async function workspaceOnDisk() {
	const disk = new PretendDisk();
	disk.put('Mine');
	const connection = await createWorkspaceIn(disk.folder('Mine'), 'Mine');
	if (connection.status !== 'connected') throw new Error(connection.status);
	return { disk, storage: connection.storage };
}

it('finds large files by name and size, without opening or changing any', async () => {
	const { disk, storage } = await workspaceOnDisk();
	const project = newProjectId();
	accepted(await storage.createProject({ id: project, name: 'Plans' }));
	accepted(await storage.createDocument(project, { id: newDocumentId(), path: 'small.md' }, 'small'));
	accepted(await storage.createDocument(project, { id: newDocumentId(), path: 'grown.md' }, 'first'));
	accepted(await storage.addAsset(project, { id: newAssetId(), path: 'photo.png' }, new Uint8Array(LARGE_FILE_BYTES)));
	disk.put('Mine/projects/Plans/grown.md', 'x'.repeat(storage.capabilities.maxDocumentBytes + 1));
	disk.put('Mine/projects/Plans/film.mp4', 'x'.repeat(2 * LARGE_FILE_BYTES));
	disk.put('Mine/private-letter.txt', 'x'.repeat(3 * LARGE_FILE_BYTES));
	const before = disk.contents();
	disk.contentsRead.length = 0;

	const sizes = await measureWorkspace(storage);

	expect(sizes).toMatchObject({
		status: 'measured',
		projectsNotMeasured: 0,
		projects: [{ name: 'Plans', documents: 2, assets: 1, unlisted: 1 }],
		largeFilesFound: 3,
		largeFiles: [
			{ path: 'grown.md', kind: 'document', opensHere: false, inBackups: false },
			{ path: 'film.mp4', kind: 'unlisted', opensHere: true, inBackups: false },
			{ path: 'photo.png', kind: 'asset', opensHere: true, inBackups: true },
		],
	});
	expect(disk.contentsRead.filter((path) => !path.endsWith('.json'))).toEqual([]);
	expect(disk.contents()).toEqual(before);
});

it('counts a project it cannot read as not measured, and refuses when the folder is out of reach', async () => {
	const { disk, storage } = await workspaceOnDisk();
	for (const name of ['Kept', 'Broken']) accepted(await storage.createProject({ id: newProjectId(), name }));
	disk.put('Mine/projects/Broken/project.json', '{');
	expect(await measureWorkspace(storage)).toMatchObject({ projects: [{ name: 'Kept' }], projectsNotMeasured: 1 });
	disk.permission = 'prompt';
	expect(await measureWorkspace(storage)).toMatchObject({ status: 'refused', reason: 'access-lost' });
});

it('names the largest files first and says how many there are', async () => {
	const storage = createMemoryStorage({ workspace: newWorkspaceId(), maxAssetBytes: 2 * LARGE_FILE_BYTES });
	const project = newProjectId();
	accepted(await storage.createProject({ id: project, name: 'Pictures' }));
	for (let at = 0; at < 22; at++)
		accepted(
			await storage.addAsset(project, { id: newAssetId(), path: `${at}.png` }, new Uint8Array(LARGE_FILE_BYTES + at)),
		);
	const sizes = await measureWorkspace(storage);
	if (sizes.status !== 'measured') throw new Error(sizes.reason);
	expect(sizes.largeFilesFound).toBe(22);
	expect(sizes.largeFiles.map(({ path }) => path)).toEqual(Array.from({ length: 20 }, (_, at) => `${21 - at}.png`));
});

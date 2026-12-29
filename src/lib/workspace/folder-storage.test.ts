import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createWorkspaceIn } from './folder-connection.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { createFolderStorage, folderReplacement } from './folder-storage.ts';
import { newDocumentId, newProjectId } from './identity.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';
import { describeWorkspaceStorage } from './storage-contract.fixture.ts';

const PROJECT = 'Mine/projects/Private plans';

async function openedIn(disk: PretendDisk) {
	disk.put('Mine');
	const connection = await createWorkspaceIn(disk.folder('Mine'), 'Mine');
	if (connection.status !== 'connected') throw new Error(connection.status);
	const { folder, workspace } = connection;
	const small = { maxDocumentBytes: 100_000, historyApartMs: 0 };
	const another = () => createFolderStorage(folder, workspace, small);
	return { disk, workspace, another, storage: another() };
}

async function withDocument(disk = new PretendDisk()) {
	const context = await openedIn(disk);
	const ref = { project: newProjectId(), document: newDocumentId() };
	accepted(await context.storage.createProject({ id: ref.project, name: 'Private plans' }));
	const created = await context.storage.createDocument(
		ref.project,
		{ id: ref.document, path: 'notes/plan.md' },
		'first',
	);
	return { ...context, ref, revision: accepted(created) };
}

for (const ignoresCase of [false, true])
	describeWorkspaceStorage(`a folder on a disk that ${ignoresCase ? 'ignores' : 'respects'} case`, async () => {
		const { storage, another } = await openedIn(new PretendDisk({ ignoresCase }));
		return { storage, reopen: async () => another() };
	});

describe('files that are not ours', () => {
	it('are listed by name, never opened, and never replaced', async () => {
		const { disk, storage, ref } = await withDocument();
		disk.put('Mine/private-letter.txt', 'mine');
		disk.put(`${PROJECT}/theirs.md`, 'theirs');
		disk.put(`${PROJECT}/plan.md.crswap`, 'half');
		disk.opened.length = 0;
		expect(accepted(await storage.openProject(ref.project)).unlisted).toEqual(['theirs.md']);
		const create = (path: string) => storage.createDocument(ref.project, { id: newDocumentId(), path }, 'new');
		expect(refusalOf(await create('theirs.md'))).toBe('path-taken');
		expect(refusalOf(await create('Theirs.md'))).toBe('path-taken');
		disk.put(`${PROJECT}/folder.md`);
		expect(refusalOf(await create('folder.md'))).toBe('path-taken');
		expect(disk.opened.filter((path) => /private-letter|theirs/.test(path))).toEqual([]);
		expect(disk.contents()).toMatchObject({
			'Mine/private-letter.txt': 'mine',
			[`${PROJECT}/theirs.md`]: 'theirs',
			[`${PROJECT}/folder.md/`]: '',
		});
	});

	it('does not call a file missing because the disk spells its folder otherwise', async () => {
		const { disk, storage, ref } = await withDocument(new PretendDisk({ ignoresCase: true }));
		accepted(await storage.createDocument(ref.project, { id: newDocumentId(), path: 'Notes/second.md' }, 'second'));
		expect(Object.keys(disk.contents())).toContain(`${PROJECT}/notes/second.md`);
		const { missing, unlisted } = accepted(await storage.openProject(ref.project));
		expect([missing, unlisted]).toEqual([[], []]);
		accepted(await storage.moveDocument(ref, 'NOTES/plan.md'));
		expect(accepted(await storage.readDocument(ref)).content).toBe('first');
	});
});

describe('a save that fails', () => {
	it.each([
		['QuotaExceededError', 'open', 'no-space', 'unchanged'],
		['QuotaExceededError', 'write', 'no-space', 'unchanged'],
		['NotAllowedError', 'write', 'access-lost', 'unchanged'],
		['NoModificationAllowedError', 'open', 'failed', 'unchanged'],
	] as const)('on %s at %s keeps the document', async (error, step, reason, stored) => {
		const { disk, storage, ref, revision } = await withDocument();
		const before = disk.contents();
		Object.assign(disk, { failWritesWith: error, failWhen: step });
		expect(await storage.saveDocument(ref, 'second', revision)).toEqual({ status: 'refused', reason, stored });
		const create = storage.createDocument(ref.project, { id: newDocumentId(), path: 'new.md' }, 'new');
		expect(await create).toEqual({ status: 'refused', reason, stored });
		disk.failWritesWith = null;
		expect(disk.contents()).toMatchObject(before);
		expect(Object.keys(disk.contents()).filter((path) => path.endsWith('new.md'))).toEqual([]);
		accepted(await storage.saveDocument(ref, 'second', revision));
	});

	it('is not called unchanged when the browser fails while finishing it', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		Object.assign(disk, { failWritesWith: 'InvalidStateError', failWhen: 'close', failOnly: /plan\.md$/ });
		expect(await storage.saveDocument(ref, 'second', revision)).toMatchObject({ reason: 'failed', stored: 'unknown' });
	});
});

describe('a folder that is no longer ours to use', () => {
	it('refuses reading and writing after access was withdrawn, and works again once it is back', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		disk.permission = 'prompt';
		expect(refusalOf(await storage.readDocument(ref))).toBe('access-lost');
		expect(refusalOf(await storage.saveDocument(ref, 'second', revision))).toBe('access-lost');
		disk.permission = 'granted';
		accepted(await storage.saveDocument(ref, 'second', revision));
	});

	it('writes nothing where the folder was moved away, also when another one took its place', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		disk.rename('Mine', 'Elsewhere');
		expect(refusalOf(await storage.saveDocument(ref, 'second', revision))).toBe('access-lost');
		disk.put('Mine/workspace.json', JSON.stringify({ kind: 'portable-workspace', format: 1, id: 'another-one' }));
		const before = disk.contents();
		expect(refusalOf(await storage.createProject({ id: newProjectId(), name: 'New' }))).toBe('access-lost');
		expect(disk.contents()).toEqual(before);
	});
});

it('puts no name, path or browser message into a refusal', async () => {
	const { disk, storage, ref, revision } = await withDocument();
	const refusals: unknown[] = [];
	for (const failWritesWith of ['QuotaExceededError', 'UnknownError', 'NotAllowedError']) {
		Object.assign(disk, { failWritesWith });
		refusals.push(await storage.saveDocument(ref, 'x', revision));
	}
	expect(inspect(refusals, { depth: null })).not.toMatch(/plan|Mine|pretend/);
});

it('promises no atomic save on Android', () => {
	expect(folderReplacement('Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/159.0.0.0 Mobile')).toBe('none');
	expect(folderReplacement('Mozilla/5.0 (X11; Linux x86_64) Chrome/159.0.0.0')).toBe('atomic');
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkspaceInside } from '#lib/workspace/folder-connection.ts';
import { PretendDisk } from '#lib/workspace/folder-handle.fixture.ts';
import { type DocumentId, newProjectId } from '#lib/workspace/identity.ts';
import { createTabWorkspace } from '#lib/workspace/tab-workspace.ts';
import { AUTOSAVE } from './local-document.svelte.ts';
import { LocalWorkspaceSession } from './local-workspace-session.svelte.ts';
import { readStructured } from './structured-reading.ts';

const { backups } = vi.hoisted(() => ({ backups: new Map<string, number>() }));
vi.mock('#lib/workspace/remembered-folders.ts', () => ({
	rememberedFolder: async (workspace: string) => ({ backedUpAt: backups.get(workspace) }),
	noteFolderBackup: async (workspace: string, at: number) => void backups.set(workspace, at),
}));

const PROJECT = 'Plans/Velociraptor/projects/Diary';

async function started() {
	const disk = new PretendDisk();
	disk.put('Plans');
	const connection = await createWorkspaceInside(disk.folder('Plans'), 'Velociraptor');
	if (connection.status !== 'connected') throw new Error('The pretend disk refused the workspace.');
	const session = new LocalWorkspaceSession();
	await session.connect(connection);
	await session.createProject('Diary');
	return { disk, session, connection };
}

async function opened(session: LocalWorkspaceSession, id: DocumentId | null) {
	const document = id && session.openDocument(id);
	if (!document) throw new Error('No document.');
	await document.open();
	return document;
}

async function writing(name = 'Monday') {
	const start = await started();
	const id = await start.session.createDocument('', name);
	return { ...start, id: id as DocumentId, document: await opened(start.session, id) };
}

const paths = ({ contents }: LocalWorkspaceSession) => contents?.documents.map(({ path }) => path).sort();
const filesOf = (disk: PretendDisk) =>
	Object.keys(disk.contents())
		.filter((path) => path.startsWith(PROJECT) && !path.includes('.workspace') && !path.endsWith('/'))
		.map((path) => path.slice(PROJECT.length + 1))
		.sort();

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true }));
afterEach(() => void vi.useRealTimers());

const documentOf = (id: DocumentId) => ({ kind: 'document', id }) as const;

describe('saving', () => {
	it('says saved only when the text is in the file', async () => {
		const { disk, session, document } = await writing();
		document.edit('first words');
		expect(document.status).toBe('unsaved');
		expect(session.unsaved).toEqual([document]);
		const saving = document.save();
		await saving;
		expect(document.status).toBe('saved');
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('first words');
		expect(session.unsaved).toEqual([]);
	});

	it('waits for a pause, never longer than its limit, and leaves one version of many saves', async () => {
		const { session, document } = await writing();
		const save = vi.spyOn(document, 'save');
		document.edit('a');
		vi.advanceTimersByTime(AUTOSAVE.afterPauseMs - 1);
		document.edit('ab');
		vi.advanceTimersByTime(AUTOSAVE.afterPauseMs - 1);
		expect(save).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		await save.mock.results[0].value;
		expect(document.status).toBe('saved');
		for (let typed = 0; typed * 1000 < AUTOSAVE.atLatestMs; typed++) {
			expect(save).toHaveBeenCalledTimes(1);
			document.edit(`abc ${typed}`);
			vi.advanceTimersByTime(1000);
		}
		expect(save).toHaveBeenCalledTimes(2);
		await save.mock.results[1].value;
		const versions = await document.earlierVersions();
		expect(versions).toHaveLength(1);
		expect(session.unsaved).toEqual([]);
	});

	it('gives back a text that was deleted by mistake half a minute after it was begun', async () => {
		const { session, id, document } = await writing();
		for (const text of ['A trip', 'A trip to the sea', 'A trip to the sea in May', '']) {
			document.edit(text);
			await document.save();
			vi.advanceTimersByTime(8000);
		}
		await session.closeDocument(id, () => false);
		const again = await opened(session, id);
		const versions = (await again.earlierVersions()) ?? [];
		expect(await Promise.all(versions.map(again.earlierText.bind(again)))).toEqual([
			'A trip to the sea in May',
			'A trip',
		]);
	});

	it('keeps the text a document had when it was closed, however soon it changes again', async () => {
		const { session, id, document } = await writing();
		document.edit('one two three');
		await document.save();
		document.edit('one two three four');
		await document.save();
		await session.closeDocument(id, () => false);
		const again = await opened(session, id);
		again.edit('one two three four five');
		await again.save();
		const [version] = (await again.earlierVersions()) ?? [];
		expect(await again.earlierText(version)).toBe('one two three four');
	});

	it('keeps the text when the disk is full, and saves it later', async () => {
		const { disk, document } = await writing();
		disk.failWritesWith = 'QuotaExceededError';
		document.edit('too much');
		await document.save();
		expect(document.status).toBe('failed');
		expect(document.needsAttention).toBe(true);
		disk.failWritesWith = null;
		await document.retry();
		expect(document.status).toBe('saved');
	});

	it.each([
		['typed', 'mine'],
		['stored', 'theirs'],
	] as const)('never overwrites another program, and keeps the %s text when told to', async (keep, left) => {
		const { disk, document } = await writing();
		disk.put(`${PROJECT}/Monday.md`, 'theirs');
		document.edit('mine');
		await document.save();
		expect(document.status).toBe('conflict');
		expect(document.stored?.content).toBe('theirs');
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('theirs');
		await document.resolve(keep);
		expect(document.status).toBe('saved');
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe(left);
	});

	it('writes a file again that another program deleted', async () => {
		const { disk, document } = await writing();
		disk.delete(`${PROJECT}/Monday.md`);
		document.edit('still here');
		await document.save();
		expect(document.status).toBe('failed');
		await document.writeAgain(document.text?.content ?? '');
		expect(document.status).toBe('saved');
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('still here');
	});
});

describe('files that another program renamed or moved', () => {
	async function renamedInFinder() {
		const start = await writing();
		start.document.edit('first words of a longer text');
		await start.document.save();
		start.document.edit('other words');
		await start.document.save();
		start.disk.rename(`${PROJECT}/Monday.md`, 'Tuesday.md');
		await start.session.lookAgain();
		await vi.waitFor(() => expect(start.session.movedFiles).toHaveLength(1));
		return start;
	}

	it('says at once that the file is gone, and asks one question', async () => {
		const { session, document } = await renamedInFinder();
		expect([document.fileIsGone, document.text?.content]).toEqual([true, 'other words']);
		expect(session.movedFiles).toMatchObject([{ from: 'Monday.md', to: 'Tuesday.md', sameContent: true }]);
		expect([session.unlisted, session.adoptable]).toEqual([[], []]);
	});

	it('goes on with it, with the open document and its versions', async () => {
		const { disk, session, id, document } = await renamedInFinder();
		await session.followMoved();
		await vi.waitFor(() => expect(document.fileIsGone).toBe(false));
		expect([paths(session), session.contents?.missing, session.movedFiles]).toEqual([['Tuesday.md'], [], []]);
		expect([document.path, document.status]).toEqual(['Tuesday.md', 'saved']);
		document.edit('more words');
		await document.save();
		expect(disk.contents()[`${PROJECT}/Tuesday.md`]).toBe('more words');
		expect(filesOf(disk)).toEqual(['Tuesday.md', 'project.json']);
		expect((await document.earlierVersions())?.length).toBeGreaterThan(1);
		expect(session.documents.get(id)).toBe(document);
	});

	it('does not ask again after a no, and lists both', async () => {
		const { session } = await renamedInFinder();
		session.keepMovedApart();
		await session.lookAgain();
		expect([session.movedFiles, session.unlisted]).toEqual([[], ['Tuesday.md']]);
	});

	it('follows a whole folder, and what is linked from it', async () => {
		const { disk, session } = await started();
		await session.createDocument('Trip', 'a', 'the first');
		await session.createDocument('Trip', 'b', 'the second');
		await session.createDocument('', 'index', '[a](Trip/a.md)');
		disk.rename(`${PROJECT}/Trip`, 'Journey');
		await session.lookAgain();
		await vi.waitFor(() => expect(session.movedFiles).toHaveLength(2));
		await session.followMoved();
		expect(paths(session)).toEqual(['Journey/a.md', 'Journey/b.md', 'index.md']);
		await vi.waitFor(() => expect(session.linksToUpdate?.documents).toHaveLength(1));
	});
});

describe('changes from elsewhere', () => {
	it('shows the new text without a question when nothing was typed, and keeps it as a version', async () => {
		const { disk, session, document } = await writing();
		disk.put(`${PROJECT}/Monday.md`, 'from another program');
		disk.put(`${PROJECT}/new.md`, 'x');
		await session.lookAgain();
		expect(document.text?.content).toBe('from another program');
		expect([document.updatedFromFile, document.status]).toEqual([true, 'saved']);
		expect(session.contents?.unlisted).toEqual(['new.md']);
		document.edit('typed here');
		expect(document.updatedFromFile).toBe(false);
		await document.save();
		const [version] = (await document.earlierVersions()) ?? [];
		expect(await document.earlierText(version)).toBe('from another program');
		await document.goBackTo('from another program');
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('from another program');
		await session.lookAgain();
		expect(document.updatedFromFile).toBe(false);
	});

	it('asks at once when something was typed, and can keep both texts', async () => {
		const { disk, session, document } = await writing();
		document.edit('mine');
		disk.put(`${PROJECT}/Monday.md`, 'theirs');
		await session.lookAgain();
		expect([document.status, document.stored?.content]).toEqual(['conflict', 'theirs']);
		const copy = await session.keepBoth(document, (name) => `${name} copy`);
		expect(session.contents?.documents.find(({ id }) => id === copy)?.path).toBe('Monday copy.md');
		expect(document.status).toBe('saved');
		expect(disk.contents()).toMatchObject({
			[`${PROJECT}/Monday.md`]: 'theirs',
			[`${PROJECT}/Monday copy.md`]: 'mine',
		});
	});

	it('forgets what it found when the person did something meanwhile', async () => {
		const { session } = await writing();
		const looking = session.lookAgain();
		await session.createDocument('', 'Tuesday');
		await looking;
		expect(paths(session)).toEqual(['Monday.md', 'Tuesday.md']);
		expect(session.problem).toBeNull();
	});
});

describe('a copied project folder', () => {
	it('stays readable, is told once, and becomes two projects', async () => {
		const { disk, session, document } = await writing();
		document.edit('text');
		await document.save();
		for (const [path, text] of Object.entries(disk.contents()))
			if (path.startsWith(`${PROJECT}/`)) disk.put(path.replace('/Diary/', '/Diary copy/'), text);
		await session.refresh();
		expect(session.projects).toMatchObject([{ state: 'duplicate-project', folders: ['Diary', 'Diary copy'] }]);
		expect(paths(session)).toEqual(['Monday.md']);
		document.edit('more');
		await document.save();
		expect(document.text?.obstacle).toMatchObject({ refusal: { reason: 'duplicate-project' } });
		const { id } = session.contents ?? {};
		if (!id) throw new Error('Nothing is open.');
		await session.keepBothProjects(id, (name) => `${name} copy`);
		expect(session.problem).toBeNull();
		expect(session.projects).toMatchObject([
			{ state: 'ready', name: 'Diary' },
			{ state: 'ready', name: 'Diary copy' },
		]);
		await vi.waitFor(() => expect(document.status).toBe('saved'));
		expect(disk.contents()[`${PROJECT} copy/Monday.md`]).toBe('text');
	});
});

describe('deleting by mistake', () => {
	it('is undone at once, and later beside whatever took the place', async () => {
		const { disk, session, id, document } = await writing();
		document.edit('precious');
		await document.save();
		await session.deleteFile(documentOf(id));
		expect(session.justDeleted?.files).toEqual([{ kind: 'document', id, path: 'Monday.md' }]);
		await session.undoDelete();
		expect([paths(session), session.justDeleted, session.emptyFolders]).toEqual([['Monday.md'], null, []]);
		await session.deleteFile(documentOf(id));
		await session.createDocument('', 'Monday');
		expect(session.justDeleted).toBeNull();
		await session.restoreDeleted((await session.deletedFiles()) ?? []);
		expect(disk.contents()[`${PROJECT}/Monday 2.md`]).toBe('precious');
		expect(await session.deletedFiles()).toEqual([]);
	});

	it('brings a whole folder back', async () => {
		const { session, id } = await writing();
		await session.moveFile(documentOf(id), 'Week/Monday.md');
		await session.createDocument('Week', 'Tuesday');
		await session.deleteFolder('Week');
		await session.undoDelete();
		expect(paths(session)).toEqual(['Week/Monday.md', 'Week/Tuesday.md']);
	});
});

describe('files from elsewhere', () => {
	it('copies chosen files under free names, and says which it could not take', async () => {
		const { disk, session } = await writing();
		const added = await session.importFiles(
			[
				new File(['one'], 'Monday.md'),
				new File(['two'], 'Monday.markdown'),
				new File(['three'], 'letter.docx'),
				new File([new Uint8Array([0xfc, 0x3b])], 'table.csv'),
			].map((file) => ({ file, path: file.name })),
			'In',
		);
		expect(added).toHaveLength(2);
		expect(paths(session)).toEqual(['In/Monday 2.md', 'In/Monday.md', 'Monday.md']);
		expect(disk.contents()[`${PROJECT}/In/Monday 2.md`]).toBe('two');
		expect(session.problem).toEqual({
			kind: 'not-imported',
			files: [
				{ name: 'letter.docx', reason: 'invalid-path' },
				{ name: 'table.csv', reason: 'invalid-content' },
			],
		});
	});

	it('adds everything it finds in one step, and renames only when asked', async () => {
		const { disk, session } = await writing();
		for (const name of ['a.md', 'O\u0308l.md', 'old.markdown', 'photo.png', '.DS_Store'])
			disk.put(`${PROJECT}/${name}`, 'x');
		await session.refresh();
		expect(session.adoptable.sort()).toEqual(['O\u0308l.md', 'a.md', 'photo.png']);
		await session.adoptAll();
		expect(paths(session)).toEqual(['Monday.md', 'a.md', '\u00d6l.md']);
		await session.adoptFile('old.markdown');
		expect(paths(session)).toContain('old.md');
		expect(session.adoptable).toEqual([]);
	});
});

describe('pictures', () => {
	const file = (path: string, content: string) => ({ file: new File([content], path), path });

	it('come with a dropped folder, and are shown, moved and brought back like documents', async () => {
		const { disk, session } = await writing();
		const dropped = [file('Trip/day.md', '![Sea](img/sea.png)'), file('Trip/img/sea.png', 'blue')];
		await session.importFiles(dropped, '');
		await session.importFiles(dropped, '');
		expect(session.contents?.assets.map(({ path }) => path)).toEqual(['Trip/img/sea.png', 'Trip 2/img/sea.png']);
		expect(session.importing).toBeNull();

		const [picture] = session.contents?.assets ?? [];
		const day = session.contents?.documents.find(({ path }) => path === 'Trip/day.md');
		const document = await opened(session, day?.id as DocumentId);
		expect(session.linkedPicture(document, 'img/sea.png')).toBe(picture.id);
		expect(session.linkedPicture(document, 'day.md')).toBeNull();
		expect(await (await session.readPicture(picture.id))?.text()).toBe('blue');

		await session.moveFolder('Trip', 'Journey');
		expect(session.linkedPicture(document, 'img/sea.png')).toBe(picture.id);
		await session.deleteFolder('Journey');
		expect(disk.contents()[`${PROJECT}/Journey/img/sea.png`]).toBeUndefined();
		await session.undoDelete();
		expect(disk.contents()[`${PROJECT}/Journey/img/sea.png`]).toBe('blue');
	});

	it('are taken as another program left them', async () => {
		const { disk, session } = await writing();
		await session.importFiles([file('sea.png', 'blue')], '');
		disk.put(`${PROJECT}/sea.png`, 'deep green');
		await session.takeChangedPictures();
		expect(session.problem).toBeNull();
		await session.refresh();
		expect(session.contents?.assets).toMatchObject([{ bytes: 10 }]);
		disk.put(`${PROJECT}/sea.png`, 'light grey');
		const [picture] = session.contents?.assets ?? [];
		expect(await (await session.readPicture(picture.id))?.text()).toBe('light grey');
	});
});

describe('links after a move', () => {
	it('are counted, and written only after a yes', async () => {
		const { disk, session, id } = await writing();
		await session.createDocument('', 'Index', 'See [Monday](Monday.md).');
		await session.createDocument('', 'Other', 'Nothing.');
		await session.moveFile(documentOf(id), 'Week/Day.md');
		await vi.waitFor(() => expect(session.linksToUpdate?.documents).toHaveLength(1));
		expect(disk.contents()[`${PROJECT}/Index.md`]).toContain('(Monday.md)');
		await session.updateLinks();
		expect([session.problem, session.linksToUpdate]).toEqual([null, null]);
		expect(disk.contents()[`${PROJECT}/Index.md`]).toBe('See [Monday](Week/Day.md).');
	});
});

describe('coming back another day', () => {
	it('opens the project and the documents that were open last', async () => {
		const { session, connection, id } = await writing();
		const project = session.contents?.id;
		await session.createProject('A second one');
		await session.selectProject(project as NonNullable<typeof project>);
		await opened(session, await session.createDocument('', 'Tuesday'));
		const later = new LocalWorkspaceSession();
		await vi.waitFor(async () => {
			await later.connect(connection);
			expect(await later.resume()).toHaveLength(2);
		});
		expect(later.contents?.id).toBe(project);
		expect(await later.resume()).toContain(id);
	});

	it('keeps the name a person gives the workspace', async () => {
		const { session, connection } = await started();
		await session.renameWorkspace(' Work ');
		expect(session.connection?.name).toBe('Work');
		expect(session.connection?.folder).toBe(connection.folder);
	});
});

describe('entering a workspace', () => {
	it('leads from a new workspace to an empty document, and from a known one to what was open', async () => {
		const disk = new PretendDisk();
		disk.put('Plans');
		const connection = await createWorkspaceInside(disk.folder('Plans'), 'Household');
		if (connection.status !== 'connected') throw new Error('The pretend disk refused the workspace.');
		const first = new LocalWorkspaceSession();
		await first.enter(connection, { created: true });
		expect(paths(first)).toEqual(['Untitled.md']);
		expect(first.toShow).toEqual([first.typeInto]);
		expect(first.savedHere).toBe(false);
		const document = await opened(first, first.toShow[0]);
		document.edit('milk');
		await document.save();
		expect(first.savedHere).toBe(true);
		await vi.waitFor(() =>
			expect(disk.contents()['Plans/Household/.workspace/last-opened.json']).toContain(document.ref.document),
		);

		const later = new LocalWorkspaceSession();
		await later.enter(connection);
		expect(later.toShow).toEqual([document.ref.document]);
		expect(later.typeInto).toBeNull();
		expect(paths(later)).toEqual(['Untitled.md']);
	});

	it('starts to write in a tab without a folder', async () => {
		const session = new LocalWorkspaceSession();
		await session.startInTab('Household');
		expect(paths(session)).toEqual(['Untitled.md']);
		expect(session.toShow).toEqual([session.typeInto]);
		const document = await opened(session, session.toShow[0]);
		document.edit('milk');
		await document.save();
		expect(session.savedHere).toBe(false);
	});
});

describe('losing the folder', () => {
	it('keeps the text, says so, and saves it after a new permission', async () => {
		const { disk, session, document } = await writing();
		document.edit('written on the train');
		disk.permission = 'prompt';
		await document.save();
		expect(session.accessLost).toBe(true);
		expect(document.holdsUnsavedText).toBe(true);
		disk.answerToQuestion = 'denied';
		await session.reconnect();
		expect(session.problem).toEqual({ kind: 'reconnect', problem: 'denied' });
		expect(document.text?.content).toBe('written on the train');
		disk.answerToQuestion = 'granted';
		await session.reconnect();
		expect(session.accessLost).toBe(false);
		expect(document.status).toBe('saved');
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('written on the train');
	});

	it('writes nothing into another workspace at the same place', async () => {
		const { disk, session, document } = await writing();
		const manifest = 'Plans/Velociraptor/workspace.json';
		disk.put(manifest, disk.contents()[manifest].replace(/"id": ?"[^"]+"/, '"id":"somebody-else"'));
		const before = disk.contents();
		document.edit('mine');
		await document.save();
		await session.reconnect();
		expect(session.problem).toEqual({ kind: 'reconnect', problem: 'different-workspace' });
		expect(disk.contents()).toEqual(before);
	});

	it('forgets names and text when another folder is connected', async () => {
		const { session } = await writing();
		const other = await started();
		await session.connect(other.connection);
		expect(session.documents.size).toBe(0);
		expect(paths(session)).toEqual([]);
	});
});

describe('disconnecting', () => {
	it('lets nothing that was still waiting reach the folder or the next one', async () => {
		const { disk, session, document } = await writing();
		const before = disk.contents();
		const waiting = [document.open(), document.move('Elsewhere.md'), document.delete()];
		session.disconnect();
		const other = await started();
		const untouched = other.disk.contents();
		await session.connect(other.connection);
		await Promise.all(waiting);
		expect(disk.contents()).toEqual(before);
		expect(other.disk.contents()).toEqual(untouched);
		expect(document.phase.name).not.toBe('open');
	});
});

describe('what the last save left behind', () => {
	it.each([
		['last-save', 'saved here'],
		['stored', 'changed elsewhere'],
	] as const)('is shown on opening, and %s settles it', async (use, left) => {
		const { disk, session, id, document } = await writing();
		document.edit('saved here');
		await document.save();
		await session.closeDocument(id, () => false);
		disk.put(`${PROJECT}/Monday.md`, 'changed elsewhere');
		const again = await opened(session, id);
		expect(again.lastSave).toEqual({ interrupted: false, content: 'saved here' });
		again.edit('typed over the question');
		expect(again.text?.content).toBe('changed elsewhere');
		await again.settleLastSave(use);
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe(left);
		await session.closeDocument(id, () => false);
		expect((await opened(session, id)).lastSave).toBeNull();
	});

	it('brings back the newest text of a missing document', async () => {
		const { disk, session, id, document } = await writing();
		document.edit('saved here');
		await document.save();
		await session.closeDocument(id, () => false);
		disk.delete(`${PROJECT}/Monday.md`);
		const again = await opened(session, id);
		expect(again.phase).toEqual({ name: 'refused', reason: 'missing', recovered: 'saved here' });
		await again.writeAgain('saved here');
		expect(again.status).toBe('saved');
	});
});

describe('files and folders', () => {
	it('moves a folder with an open document, and the next save goes to the new place', async () => {
		const { disk, session, id, document } = await writing();
		await session.moveFile(documentOf(id), 'Week/Monday.md');
		await session.createDocument('Week', 'Tuesday');
		document.edit('unsaved while moving');
		await session.moveFolder('Week', 'Year/Week 1');
		expect(session.problem).toBeNull();
		expect(document.path).toBe('Year/Week 1/Monday.md');
		expect(document.status).toBe('unsaved');
		await document.save();
		expect(document.status).toBe('saved');
		expect(filesOf(disk)).toEqual(['Year/Week 1/Monday.md', 'Year/Week 1/Tuesday.md', 'project.json']);
		expect(disk.contents()[`${PROJECT}/Year/Week 1/Monday.md`]).toBe('unsaved while moving');
	});

	it('says how far it came when a move stops half way', async () => {
		const { disk, session, id } = await writing();
		await session.moveFile(documentOf(id), 'Week/Monday.md');
		await session.createDocument('Week', 'Tuesday');
		disk.failWritesWith = 'QuotaExceededError';
		disk.failOnly = /Year\/Tuesday/;
		await session.moveFolder('Week', 'Year');
		expect(session.problem).toEqual({ kind: 'partly', done: 1, wanted: 2 });
		expect(paths(session)).toEqual(['Week/Tuesday.md', 'Year/Monday.md']);
	});

	it('keeps a folder in view after its last document has left, and writes no empty folder', async () => {
		const { disk, session, id } = await writing();
		expect(session.createFolder('', 'Ideas')).toBe('Ideas');
		expect(filesOf(disk)).toEqual(['Monday.md', 'project.json']);
		await session.moveFile(documentOf(id), 'Ideas/Monday.md');
		expect(session.emptyFolders).toEqual([]);
		await session.deleteFile(documentOf(id));
		expect(session.emptyFolders).toEqual(['Ideas']);
		expect(session.documents.size).toBe(0);
	});

	it('deletes the documents of a folder and nothing the project does not list', async () => {
		const { disk, session, id } = await writing();
		await session.moveFile(documentOf(id), 'Week/Monday.md');
		disk.put(`${PROJECT}/Week/receipt.pdf`, 'private');
		await session.refresh();
		await session.deleteFolder('Week');
		expect(session.problem).toEqual({ kind: 'name', problem: 'holds-other-files' });
		disk.delete(`${PROJECT}/Week/receipt.pdf`);
		await session.refresh();
		await session.deleteFolder('Week');
		expect(paths(session)).toEqual([]);
		expect(session.emptyFolders).toEqual([]);
	});

	it('does not delete an open document that another program has changed', async () => {
		const { disk, session, id } = await writing();
		disk.put(`${PROJECT}/Monday.md`, 'theirs');
		await session.deleteFile(documentOf(id));
		expect(session.problem).toEqual({ kind: 'refused', reason: 'conflict', doubtful: false });
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('theirs');
	});

	it('duplicates, adopts and forgets', async () => {
		const { disk, session, id, document } = await writing();
		document.edit('text');
		await document.save();
		await session.duplicateDocument(id, (name) => `${name} copy`);
		disk.put(`${PROJECT}/found.txt`, 'from elsewhere');
		await session.refresh();
		await session.adoptFile('found.txt');
		expect(paths(session)).toEqual(['Monday copy.md', 'Monday.md', 'found.txt']);
		expect(disk.contents()[`${PROJECT}/Monday copy.md`]).toBe('text');
		disk.delete(`${PROJECT}/Monday.md`);
		await session.refresh();
		await session.forgetMissing(id);
		expect(paths(session)).toEqual(['Monday copy.md', 'found.txt']);
	});

	it('puts a damaged project list back when asked', async () => {
		const { disk, session } = await writing();
		await session.createDocument('', 'Tuesday');
		disk.put(`${PROJECT}/project.json`, '{');
		await session.refresh();
		const [damaged] = session.projects;
		if (damaged.state !== 'damaged' || !damaged.restorable) throw new Error('Not reported as damaged.');
		await session.restoreProject(damaged.restorable.id);
		expect(paths(session)).toEqual(['Monday.md', 'Tuesday.md']);
	});
});

describe('text and Markdown files', () => {
	it('keeps every character through saving and opening again, and empties a file when all text is deleted', async () => {
		const { disk, session } = await started();
		const id = (await session.createDocument('', 'Übersicht 🦖', '', '.txt')) as DocumentId;
		const document = await opened(session, id);
		expect(document.text?.content).toBe('');
		const words = 'Grüße, Привет, 你好, e\u0301, 👩‍👩‍👧\r\n';
		document.edit(words);
		await session.closeDocument(id, () => false);
		expect(disk.contents()[`${PROJECT}/Übersicht 🦖.txt`]).toBe(words);
		const again = await opened(session, id);
		expect(again.text?.content).toBe(words);
		again.edit('');
		await again.save();
		expect(again.status).toBe('saved');
		expect(disk.contents()[`${PROJECT}/Übersicht 🦖.txt`]).toBe('');
	});

	it('refuses half a character without losing the text, and saves once it is whole', async () => {
		const { disk, document } = await writing();
		document.edit('half \uD83E');
		await document.save();
		expect(document.text?.obstacle).toMatchObject({ kind: 'failed', refusal: { reason: 'invalid-content' } });
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('');
		document.edit('whole 🦖');
		await document.save();
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('whole 🦖');
	});

	it('finds the document a link leads to, also after the linking one has moved', async () => {
		const { session, id, document } = await writing();
		const plan = await session.createDocument('Work', 'Der Plän');
		expect(session.linkedDocument(document, 'Work/Der%20Pl%C3%A4n.md#part')).toBe(plan);
		expect(session.linkedDocument(document, 'Work/der%20pla%CC%88n.md')).toBe(plan);
		expect(session.linkedDocument(document, 'Work/gone.md')).toBeNull();
		expect(session.linkedDocument(document, '../Work/Der%20Pl%C3%A4n.md')).toBeNull();
		await session.moveFile(documentOf(id), 'Diary/Monday.md');
		expect(session.linkedDocument(document, '../Work/Der%20Pl%C3%A4n.md')).toBe(plan);
	});

	it('leads nowhere from a document whose project is no longer the open one', async () => {
		const { session, document } = await writing();
		await session.createProject('Trip');
		await session.createDocument('', 'Monday');
		expect(session.linkedDocument(document, 'Monday.md')).toBeNull();
	});
});

describe('a workspace only in this tab', () => {
	it('never says saved, and is lost on leaving until a backup file holds it', async () => {
		const { session } = await writing();
		const tab = createTabWorkspace();
		await session.openTab(tab);
		expect(session.connection).toBeNull();
		expect(session.losesOnLeaving).toBe(false);
		await session.createProject('Trip');
		const document = await opened(session, await session.createDocument('', 'Packing'));
		document.edit('socks');
		await document.save();
		expect(document.status).toBe('only-in-this-tab');
		expect(session.unsaved).toEqual([]);
		expect(session.losesOnLeaving).toBe(true);
		tab.beginCopy()();
		expect(session.losesOnLeaving).toBe(false);
		session.disconnect();
		await tab.storage.createProject({ id: newProjectId(), name: 'Later' });
		expect(session.losesOnLeaving).toBe(false);
	});
});

describe('closing a panel', () => {
	it('saves first, and keeps the text here when that fails', async () => {
		const { disk, session, id, document } = await writing();
		document.edit('last words');
		disk.failWritesWith = 'QuotaExceededError';
		await session.closeDocument(id, () => false);
		expect(session.unsaved).toEqual([document]);
		disk.failWritesWith = null;
		await session.closeDocument(id, () => false);
		expect(session.documents.size).toBe(0);
		expect(disk.contents()[`${PROJECT}/Monday.md`]).toBe('last words');
	});

	it('leaves the document open when its panel came back meanwhile', async () => {
		const { session, id, document } = await writing();
		document.edit('back again');
		await session.closeDocument(id, () => true);
		expect(session.documents.get(id)).toBe(document);
	});
});

describe('a table in the folder', () => {
	const BEFORE = '\uFEFF"Größe";Preis\r\n"007";1,50\r\n';
	const file = `${PROJECT}/Preise.csv`;

	async function table() {
		const start = await started();
		const id = await start.session.createDocument('', 'Preise', BEFORE, '.csv');
		const document = await opened(start.session, id);
		const change = (raw: string) => {
			const read = readStructured('Table.csv', document.text?.content ?? '');
			if (read.as !== 'grid') throw new Error('No grid.');
			document.edit(read.grid.with({ kind: 'cells', edits: [{ col: 1, row: 1, raw: raw }] }).toText());
		};
		return { ...start, document, change };
	}

	it('stays whole on the disk when a save is refused, and is saved later', async () => {
		const { disk, document, change } = await table();
		expect(disk.contents()[file]).toBe(BEFORE);
		disk.failWritesWith = 'QuotaExceededError';
		change('2,75');
		await document.save();
		expect(document.status).toBe('failed');
		expect(disk.contents()[file]).toBe(BEFORE);
		disk.failWritesWith = null;
		await document.retry();
		expect(disk.contents()[file]).toBe(BEFORE.replace('1,50', '2,75'));
	});

	it('goes back to the bytes of an earlier revision', async () => {
		const { disk, session, document, change } = await table();
		change('2,75');
		await document.save();
		const earlier = await session.storage.earlierRevisions(document.ref);
		if (earlier.status !== 'done') throw new Error('No history.');
		const kept = await session.storage.readRevision(document.ref, earlier.value[0].revision);
		if (kept.status !== 'done') throw new Error('No revision.');
		document.edit(kept.value);
		await document.save();
		expect(disk.contents()[file]).toBe(BEFORE);
	});
});

describe('the last backup file', () => {
	const at = Date.UTC(2026, 11, 28);

	it('is known until the workspace is left', async () => {
		const { session } = await started();
		expect(session.lastBackup).toBeNull();
		session.noteBackup({ at, complete: false });
		expect(session.lastBackup).toEqual({ at, complete: false });
		session.disconnect();
		expect(session.lastBackup).toBeNull();
	});

	it('comes back with a remembered folder, if it was complete', async () => {
		const { session, connection } = await started();
		session.noteBackup({ at, complete: true });
		session.noteBackup({ at: at + 1, complete: false });
		session.disconnect();
		await session.connect(connection);
		await vi.waitFor(() => expect(session.lastBackup).toEqual({ at, complete: true }));
	});
});

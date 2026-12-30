import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	canWorkInFolder,
	chooseFolder,
	createWorkspaceIn,
	createWorkspaceInside,
	type FolderAnswer,
	lookAtRemembered,
	openWorkspaceFolder,
	previewFolder,
	reconnectWorkspace,
	renameWorkspace,
	useFolder,
} from './folder-connection.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { newProjectId, newWorkspaceId } from './identity.ts';
import { manifestText } from './manifest.ts';

const connected = (answer: FolderAnswer) => {
	if (answer.status !== 'connected') throw new Error(answer.status === 'refused' ? answer.problem : answer.status);
	return answer;
};
const outcome = (answer: FolderAnswer) => (answer.status === 'refused' ? answer.problem : answer.status);
const manifest = (id = newWorkspaceId(), name = 'Velociraptor') =>
	manifestText({ kind: 'portable-workspace', format: 2, id, name });

const diskWith = (files: Record<string, string>) => {
	const disk = new PretendDisk();
	disk.put('Plans');
	for (const [path, text] of Object.entries(files)) disk.put(path, text);
	return disk;
};

describe('choosing a folder', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('is offered only where the browser has a folder picker', () => {
		expect(canWorkInFolder()).toBe(false);
		vi.stubGlobal('showDirectoryPicker', async () => null);
		expect(canWorkInFolder()).toBe(true);
	});

	it.each([
		['AbortError', 'cancelled'],
		['SecurityError', 'denied'],
	])('turns %s into %s', async (name, problem) => {
		vi.stubGlobal('showDirectoryPicker', async () => {
			throw new DOMException('/home/somebody', name);
		});
		expect(await chooseFolder()).toEqual({ status: 'refused', problem });
	});
});

describe('creating inside a chosen folder', () => {
	it('adds one folder, keeps only that one, and opens nothing else', async () => {
		const disk = diskWith({ 'Plans/taxes.txt': 'private', 'Plans/letters/a.txt': 'private' });
		const { folder, workspace } = connected(await createWorkspaceInside(disk.folder('Plans'), 'Velociraptor'));
		expect(folder.name).toBe('Velociraptor');
		expect(disk.contents()).toEqual({
			'Plans/taxes.txt': 'private',
			'Plans/letters/a.txt': 'private',
			'Plans/Velociraptor/workspace.json': manifest(workspace),
		});
		expect(new Set(disk.opened)).toEqual(new Set(['Plans/Velociraptor/workspace.json']));
	});

	it.each([
		['a folder with files', { 'Plans/Velociraptor/thesis.txt': 'mine' }],
		['a file', { 'Plans/Velociraptor': 'mine' }],
	])('leaves %s of that name alone and takes the next one', async (_, files) => {
		const disk = diskWith(files);
		const { folder } = connected(await createWorkspaceInside(disk.folder('Plans'), 'Velociraptor'));
		expect(folder.name).toBe('Velociraptor 2');
		expect(disk.contents()).toMatchObject(files);
		expect(disk.opened.filter((path) => path.endsWith('thesis.txt'))).toEqual([]);
	});

	it.each([
		'Plans/Velociraptor/workspace.json',
		'Plans/workspace.json',
	])('offers the workspace that is already there: %s', async (path) => {
		const disk = diskWith({ [path]: manifest() });
		const before = disk.contents();
		const answer = await createWorkspaceInside(disk.folder('Plans'), 'Velociraptor');
		if (answer.status !== 'already-a-workspace') throw new Error(answer.status);
		expect(disk.contents()).toEqual(before);
		expect(outcome(await openWorkspaceFolder(answer.folder))).toBe('connected');
	});

	it.each([
		['QuotaExceededError', 'write', 'no-space'],
		['NotAllowedError', 'write', 'denied'],
		['NoModificationAllowedError', 'open', 'not-writable'],
		['UnknownError', 'close', 'not-writable'],
	] as const)('takes its own folder away again when the test write ends in %s', async (error, step, problem) => {
		const disk = diskWith({ 'Plans/taxes.txt': 'private' });
		const real = disk.folder('Plans');
		const parent = Object.assign(Object.create(null), real, {
			getDirectoryHandle: async (...args: Parameters<FileSystemDirectoryHandle['getDirectoryHandle']>) => {
				const child = await real.getDirectoryHandle(...args);
				Object.assign(disk, { failWritesWith: error, failWhen: step });
				return child;
			},
			removeEntry: async (name: string) => {
				disk.failWritesWith = null;
				await real.removeEntry(name, { recursive: true });
			},
		});
		const answer = await createWorkspaceInside(parent, 'Velociraptor');
		expect(outcome(answer)).toBe(problem);
		expect(disk.contents()).toEqual({ 'Plans/taxes.txt': 'private' });
	});
});

describe('creating in a folder made for it', () => {
	it('uses an empty folder itself, also one a file manager has looked into', async () => {
		const disk = diskWith({ 'Plans/.DS_Store': 'finder' });
		expect(connected(await createWorkspaceIn(disk.folder('Plans'), 'Plans')).folder.name).toBe('Plans');
		expect(Object.keys(disk.contents())).toEqual(['Plans/.DS_Store', 'Plans/workspace.json']);
	});

	it('refuses a folder with files and changes nothing', async () => {
		const disk = diskWith({ 'Plans/taxes.txt': 'private' });
		expect(outcome(await createWorkspaceIn(disk.folder('Plans'), 'Plans'))).toBe('not-empty');
		expect(disk.contents()).toEqual({ 'Plans/taxes.txt': 'private' });
	});
});

describe('names', () => {
	it('names the folder after the workspace, in characters every disk takes', async () => {
		const disk = diskWith({});
		const made = connected(await createWorkspaceInside(disk.folder('Plans'), 'Novel: draft?'));
		expect(made.name).toBe('Novel: draft?');
		expect(made.folder.name).not.toMatch(/[:?]/);
		expect(connected(await openWorkspaceFolder(made.folder)).name).toBe('Novel: draft?');
	});

	it('uses the name of the folder where an older workspace has none', async () => {
		const id = newWorkspaceId();
		const text = JSON.stringify({ kind: 'portable-workspace', format: 1, id });
		const disk = diskWith({ 'Plans/workspace.json': text });
		const older = connected(await openWorkspaceFolder(disk.folder('Plans')));
		expect(older.name).toBe('Plans');
		expect(disk.contents()['Plans/workspace.json']).toBe(text);
		expect(connected(await renameWorkspace(older, 'Work')).name).toBe('Work');
		const again = connected(await openWorkspaceFolder(disk.folder('Plans')));
		expect([again.name, again.workspace, again.folder.name]).toEqual(['Work', id, 'Plans']);
		expect(outcome(await renameWorkspace({ ...older, workspace: newWorkspaceId() }, 'X'))).toBe('different-workspace');
	});
});

describe('using a folder of notes', () => {
	const notes = {
		'Plans/a.md': '# a',
		'Plans/sub/b.csv': 'x,y',
		'Plans/photo.png': 'pixels',
		'Plans/.git/x.md': 'x',
		'Plans/tool.pdf': 'pages',
	};

	it('says first what it would list, and then adds the two lists and changes nothing else', async () => {
		const disk = diskWith(notes);
		const folder = disk.folder('Plans');
		expect(await previewFolder(folder)).toEqual({
			status: 'found',
			documents: ['a.md', 'sub/b.csv'],
			pictures: ['photo.png'],
			others: 1,
		});
		expect(disk.contents()).toEqual(notes);
		const read: string[] = [];
		const { storage, name } = connected(
			await useFolder(folder, 'Notes', (done, total) => read.push(`${done}/${total}`)),
		);
		expect(read).toEqual(['1/1']);
		expect(name).toBe('Notes');
		expect(disk.contents()).toMatchObject(notes);
		expect(Object.keys(disk.contents())).toHaveLength(7);
		const projects = await storage.projects();
		if (projects.status !== 'done' || projects.value[0]?.state !== 'ready') throw new Error('No project');
		const opened = await storage.openProject(projects.value[0].id);
		expect(opened).toMatchObject({
			status: 'done',
			value: { name: 'Notes', missing: [], unlisted: ['tool.pdf'], assets: [{ path: 'photo.png', bytes: 6 }] },
		});
		if (opened.status !== 'done') return;
		const picture = await storage.readAsset(opened.value.id, opened.value.assets[0].id);
		expect(picture).toMatchObject({ status: 'done', value: new TextEncoder().encode('pixels') });
	});

	it('refuses a folder that already has a list, and leaves a workspace alone', async () => {
		const listed = diskWith({ 'Plans/project.json': '{}' });
		expect(outcome(await useFolder(listed.folder('Plans'), 'Notes'))).toBe('not-empty');
		expect(Object.keys(listed.contents())).toEqual(['Plans/project.json']);
		const workspace = diskWith({ 'Plans/workspace.json': manifest() });
		expect((await useFolder(workspace.folder('Plans'), 'Notes')).status).toBe('already-a-workspace');
	});
});

describe('a remembered folder', () => {
	const project = JSON.stringify({
		kind: 'portable-project',
		format: 1,
		id: newProjectId(),
		name: 'Novel',
		documents: [],
		assets: [],
	});

	it('shows its name and projects only where the browser already allows it', async () => {
		const id = newWorkspaceId();
		const disk = diskWith({
			'Plans/workspace.json': manifest(id, 'Work'),
			'Plans/projects/Novel/project.json': project,
		});
		const folder = disk.folder('Plans');
		expect(await lookAtRemembered(folder, id)).toEqual({ state: 'known', name: 'Work', projects: ['Novel'] });
		expect(await lookAtRemembered(folder, newWorkspaceId())).toEqual({ state: 'gone' });
		Object.assign(folder, { queryPermission: async () => 'prompt' });
		expect(await lookAtRemembered(folder, id)).toEqual({ state: 'asks-first' });
	});
});

describe('opening', () => {
	it('finds the only workspace inside, whatever its folder is called, and picks none of two', async () => {
		const disk = diskWith({ 'Plans/My work/workspace.json': manifest(), 'Plans/taxes/a.txt': 'private' });
		expect(connected(await openWorkspaceFolder(disk.folder('Plans'))).folder.name).toBe('My work');
		disk.put('Plans/Other/workspace.json', manifest());
		expect(outcome(await openWorkspaceFolder(disk.folder('Plans')))).toBe('not-a-workspace');
	});

	it.each(['Plans', 'Plans/Velociraptor'])('finds the workspace in %s', async (place) => {
		const id = newWorkspaceId();
		const disk = diskWith({ [`${place}/workspace.json`]: manifest(id) });
		const before = disk.contents();
		const { folder, workspace } = connected(await openWorkspaceFolder(disk.folder('Plans')));
		expect([folder.name, workspace]).toEqual([place.split('/').at(-1), id]);
		expect(disk.contents()).toEqual(before);
	});

	it.each([
		['not-a-workspace', { 'Plans/taxes.txt': 'private' }],
		['damaged', { 'Plans/workspace.json': '{ half' }],
		['damaged', { 'Plans/workspace.json': '{"name":"another program"}' }],
		['newer-format', { 'Plans/workspace.json': '{"kind":"portable-workspace","format":3}' }],
	])('says %s and leaves the folder as it was', async (problem, files: Record<string, string>) => {
		const disk = diskWith(files);
		expect(outcome(await openWorkspaceFolder(disk.folder('Plans')))).toBe(problem);
		expect(disk.contents()).toEqual(files);
	});

	it('says so when the folder accepts no writes', async () => {
		const disk = diskWith({ 'Plans/workspace.json': manifest() });
		Object.assign(disk, { failWritesWith: 'NoModificationAllowedError', failWhen: 'open' });
		expect(outcome(await openWorkspaceFolder(disk.folder('Plans')))).toBe('not-writable');
	});
});

describe('reconnecting', () => {
	async function remembered() {
		const disk = diskWith({});
		const { folder, workspace } = connected(await createWorkspaceInside(disk.folder('Plans'), 'Velociraptor'));
		return { disk, folder, workspace };
	}

	it('asks only when the browser no longer grants access', async () => {
		const { disk, folder, workspace } = await remembered();
		expect(outcome(await reconnectWorkspace(folder, workspace))).toBe('connected');
		expect(disk.questions).toBe(0);
		disk.permission = 'prompt';
		expect(outcome(await reconnectWorkspace(folder, workspace))).toBe('connected');
		expect(disk.questions).toBe(1);
	});

	it('says denied, and can be tried again', async () => {
		const { disk, folder, workspace } = await remembered();
		Object.assign(disk, { permission: 'prompt', answerToQuestion: 'denied' });
		expect(outcome(await reconnectWorkspace(folder, workspace))).toBe('denied');
		disk.answerToQuestion = 'granted';
		expect(outcome(await reconnectWorkspace(folder, workspace))).toBe('connected');
	});

	it('tells a moved, an emptied and a replaced folder apart and writes to none', async () => {
		const { disk, folder, workspace } = await remembered();
		const reconnect = async () => outcome(await reconnectWorkspace(folder, workspace));
		disk.rename('Plans/Velociraptor', 'Moved');
		expect(await reconnect()).toBe('missing');
		disk.put('Plans/Velociraptor');
		expect(await reconnect()).toBe('not-a-workspace');
		disk.put('Plans/Velociraptor/workspace.json', manifest());
		const before = disk.contents();
		expect(await reconnect()).toBe('different-workspace');
		expect(disk.contents()).toEqual(before);
	});
});

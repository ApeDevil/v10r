import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { BackupManifest } from './backup-manifest.ts';
import { BACKUP_LIMITS, type BackupRequest, type CreatedBackup, createBackup } from './create-backup.ts';
import { contentSha256 } from './file-storage.ts';
import { createWorkspaceIn } from './folder-connection.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { createFolderStorage } from './folder-storage.ts';
import { newAssetId, newDocumentId, newProjectId, newWorkspaceId, newWriterId, type ProjectId } from './identity.ts';
import { createMemoryStorage, MemoryFiles } from './memory-storage.ts';
import { type Backup, type OpeningOptions, openBackup, restoreFromBackup } from './open-backup.ts';
import type { WorkspaceStorage } from './storage.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';
import { createStoredZip, readStoredZip } from './stored-zip.ts';

const TEXTS = {
	'notes/plan.md': '\uFEFFGrüße, 日本語, 👩‍🔬\r\n[chart](../images/chart.png)\n',
	'empty.txt': '',
	'table.csv': 'a;b\n1;"x\ny"\n',
};
const PIXELS = new Uint8Array([0, 255, 137, 80, 13, 10, 26]);

async function fill(storage: WorkspaceStorage, name: string, texts: Record<string, string> = TEXTS) {
	const id = newProjectId();
	accepted(await storage.createProject({ id, name }));
	const documents = [];
	for (const [path, content] of Object.entries(texts)) {
		const document = newDocumentId();
		documents.push({ project: id, document });
		accepted(await storage.createDocument(id, { id: document, path }, content));
	}
	accepted(await storage.addAsset(id, { id: newAssetId(), path: 'images/chart.png' }, PIXELS));
	return { id, documents };
}

function inMemory(files = new MemoryFiles()) {
	return { files, storage: createMemoryStorage({ workspace: newWorkspaceId(), files }) };
}

async function inFolder({ ignoresCase = false } = {}) {
	const disk = new PretendDisk({ ignoresCase });
	disk.put('Mine');
	const connection = await createWorkspaceIn(disk.folder('Mine'), 'Mine');
	if (connection.status !== 'connected') throw new Error(connection.status);
	const { folder, workspace } = connection;
	const reopened = () => createFolderStorage(folder, workspace, { historyApartMs: 0 });
	const storage = reopened();
	return { disk, storage, reopen: reopened };
}

async function created(request: BackupRequest): Promise<CreatedBackup> {
	const answer = await createBackup(request);
	if (answer.status !== 'created') throw new Error(inspect(answer));
	return answer;
}

async function opened(file: Blob, options?: OpeningOptions): Promise<Backup> {
	const answer = await openBackup(file, options);
	if (answer.status !== 'opened') throw new Error(inspect(answer));
	return answer.backup;
}

const problemOf = async (file: Blob, options?: OpeningOptions) => {
	const answer = await openBackup(file, options);
	return answer.status === 'refused' ? answer.problem : answer.status;
};

async function everythingIn(storage: WorkspaceStorage, project: ProjectId) {
	const { name, documents, assets, missing, unlisted } = accepted(await storage.openProject(project));
	const texts: Record<string, string> = {};
	for (const { id, path } of documents)
		texts[path] = accepted(await storage.readDocument({ project, document: id })).content;
	const pictures: Record<string, number[]> = {};
	for (const { id, path } of assets) pictures[path] = [...accepted(await storage.readAsset(project, id))];
	return { name, documents, assets, missing, unlisted, texts, pictures };
}

describe('a round trip', () => {
	it.each([
		['a folder', () => inFolder(), 'a fresh folder', () => inFolder({ ignoresCase: true })],
		['a folder', () => inFolder(), 'a tab', async () => inMemory()],
		['a tab', async () => inMemory(), 'a fresh folder', () => inFolder()],
	])('from %s into %s keeps every byte, name and identity', async (_from, source, _to, destination) => {
		const { storage } = await source();
		const first = await fill(storage, 'Budget: 2027?');
		const second = await fill(storage, 'Budget: 2027?', { 'other.json': '{}' });
		const expected = [await everythingIn(storage, first.id), await everythingIn(storage, second.id)];
		const backup = await created({ storage });
		expect(backup).toMatchObject({
			projects: 2,
			documents: 4,
			assets: 2,
			leftOut: [],
			projectsLeftOut: 0,
			unlisted: 0,
		});
		expect([await everythingIn(storage, first.id), await everythingIn(storage, second.id)]).toEqual(expected);

		const target = (await destination()).storage;
		const { projects } = await opened(backup.file);
		for (const { project } of projects)
			expect(await restoreFromBackup({ project, storage: target })).toEqual({
				status: 'restored',
				project: project.id,
			});
		expect([await everythingIn(target, first.id), await everythingIn(target, second.id)]).toEqual(expected);
		expect(expected[0].texts).toEqual(TEXTS);

		const again = await opened((await created({ storage: target })).file);
		const listOf = (list: Backup) => list.projects.map(({ project }) => JSON.stringify(project));
		expect(listOf(again)).toEqual(listOf({ createdAt: new Date(), projects, projectsLeftOut: 0 }));
	});

	it('leaves ordinary files that can be read without this software', async () => {
		const { storage } = inMemory();
		await fill(storage, 'Plans');
		const files = await readStoredZip((await created({ storage })).file, 10);
		expect([...files.keys()].sort()).toEqual([
			'backup.json',
			'projects/Plans/empty.txt',
			'projects/Plans/images/chart.png',
			'projects/Plans/notes/plan.md',
			'projects/Plans/project.json',
			'projects/Plans/table.csv',
		]);
	});

	it('works for a project whose name is that of a project file, and for one without documents', async () => {
		const { storage } = inMemory();
		const { id } = await fill(storage, 'project.json');
		const empty = newProjectId();
		accepted(await storage.createProject({ id: empty, name: 'Empty' }));
		const { projects } = await opened((await created({ storage })).file);
		expect(projects.map(({ project }) => project.id)).toEqual([id, empty]);
		const target = inMemory().storage;
		for (const { project } of projects) await restoreFromBackup({ project, storage: target });
		expect(accepted(await target.projects())).toEqual(accepted(await storage.projects()));
	});
});

describe('what a backup holds', () => {
	it('is the saved state: earlier revisions stay behind and unsaved texts are counted', async () => {
		const { storage } = inMemory();
		const { id, documents } = await fill(storage, 'Plans', { 'plan.md': 'earlier text' });
		const [ref] = documents;
		const { revision } = accepted(await storage.readDocument(ref));
		accepted(await storage.saveDocument(ref, 'current text', revision));
		const copy = { document: ref.document, writer: newWriterId(), base: revision, content: 'unsaved text' };
		accepted(await storage.keepRecovery(id, copy));
		const backup = await created({ storage });
		expect(backup.unsavedTexts).toBe(1);
		const text = await backup.file.text();
		expect(text).toContain('current text');
		expect(text).not.toMatch(/earlier text|unsaved text/);
	});

	it('names what could not be read, and says so again when it is opened', async () => {
		const { files, storage } = inMemory();
		const { id } = await fill(storage, 'Plans');
		await fill(storage, 'Broken');
		files.remove('projects/Plans/empty.txt');
		files.put('projects/Plans/table.csv', new Uint8Array([0xff]));
		files.put('projects/Plans/images/chart.png', 'other pixels');
		files.put('projects/Plans/private.txt', 'never listed');
		files.put('projects/Broken/project.json', '{ half');
		const { file, leftOut, projectsLeftOut, unlisted } = await created({ storage });
		expect(leftOut.map(({ path, reason }) => [path, reason])).toEqual([
			['empty.txt', 'missing'],
			['table.csv', 'damaged'],
			['images/chart.png', 'damaged'],
		]);
		expect([projectsLeftOut, unlisted]).toEqual([1, 1]);
		expect(await file.text()).not.toContain('never listed');
		const backup = await opened(file);
		expect(backup.projectsLeftOut).toBe(1);
		expect(backup.projects.map(({ project, leftOut }) => [project.id, project.documents.length, leftOut])).toEqual([
			[id, 1, 3],
		]);
	});

	it('is only the chosen projects, and none when a chosen one cannot be read', async () => {
		const { storage } = inMemory();
		const [chosen] = [await fill(storage, 'Chosen'), await fill(storage, 'Private')];
		const { file } = await created({ storage, projects: [chosen.id] });
		expect((await opened(file)).projects.map(({ project }) => project.name)).toEqual(['Chosen']);
		expect(await createBackup({ storage, projects: [chosen.id, newProjectId()] })).toEqual({
			status: 'refused',
			reason: 'missing',
		});
	});

	it('is nothing at all when access is lost, a limit is reached or the person cancels', async () => {
		const { disk, storage } = await inFolder();
		await fill(storage, 'Plans');
		expect(await createBackup({ storage, limits: { ...BACKUP_LIMITS, bytes: 50 } })).toMatchObject({
			reason: 'too-large',
		});
		expect(await createBackup({ storage, limits: { ...BACKUP_LIMITS, files: 2 } })).toMatchObject({
			reason: 'too-large',
		});
		const stop = new AbortController();
		expect(await createBackup({ storage, signal: stop.signal, onProgress: () => stop.abort() })).toEqual({
			status: 'cancelled',
		});
		disk.permission = 'prompt';
		expect(await createBackup({ storage })).toEqual({ status: 'refused', reason: 'access-lost' });
	});
});

async function repacked(change: (manifest: BackupManifest, files: Map<string, Uint8Array>) => void | Promise<void>) {
	const { storage } = inMemory();
	await fill(storage, 'Plans');
	const packed = await readStoredZip((await created({ storage })).file, 10);
	const files = new Map<string, Uint8Array>();
	for (const [path, content] of packed) files.set(path, new Uint8Array(await content.arrayBuffer()));
	const manifest: BackupManifest = JSON.parse(new TextDecoder().decode(files.get('backup.json')));
	files.delete('backup.json');
	await change(manifest, files);
	const zip = createStoredZip(new Date());
	for (const [path, content] of files) zip.add(path, content);
	zip.add('backup.json', new TextEncoder().encode(JSON.stringify(manifest)));
	return zip.finish();
}

const PROJECT_FILE = 'projects/Plans/project.json';

/** Changes a file and corrects its digest, as somebody would who wants the change to go unnoticed. */
async function replaceFile(manifest: BackupManifest, files: Map<string, Uint8Array>, path: string, text: string) {
	const content = new TextEncoder().encode(text);
	files.set(path, content);
	const entry = manifest.files.find((file) => file.path === path);
	const described = { path, bytes: content.length, sha256: await contentSha256(content) };
	if (entry) Object.assign(entry, described);
	else manifest.files.push(described);
}

describe('a file that is no sound backup is refused before anything is written', () => {
	it('opens when it was only packed again without compression', async () => {
		expect(await problemOf(await repacked(() => {}))).toBe('opened');
	});

	it.each([
		'../../outside.md',
		'/etc/passwd',
		'projects/Plans/../../outside.md',
		'projects/Plans/.workspace/history/x.txt',
		'projects/../project.json',
		'projects/Plans/aux.txt',
		'projects/Plans/a\u202Etxt.md',
		'projects/Plans/C:\\Windows\\x.md',
		'projects/stray.md',
		'workspace.json',
		'__proto__',
	])('with the path %s', async (path) => {
		const unsafe = await repacked((manifest, files) => replaceFile(manifest, files, path, 'x'));
		expect(await problemOf(unsafe)).toBe('unsafe-path');
	});

	it('when a project list points outside, collides or repeats', async () => {
		const withList = (change: (project: { documents: { id: string; path: string }[] }) => void) =>
			repacked(async (manifest, files) => {
				const project = JSON.parse(new TextDecoder().decode(files.get(PROJECT_FILE)));
				change(project);
				await replaceFile(manifest, files, PROJECT_FILE, JSON.stringify(project));
			});
		for (const change of [
			(documents: { id: string; path: string }[]) => Object.assign(documents[0], { path: '../../outside.md' }),
			(documents: { id: string; path: string }[]) => Object.assign(documents[0], { path: 'not-there.md' }),
			(documents: { id: string; path: string }[]) => Object.assign(documents[0], { path: 'TABLE.csv' }),
			(documents: { id: string; path: string }[]) => Object.assign(documents[0], { id: documents[1].id }),
			(documents: { id: string; path: string }[]) => documents.pop(),
		])
			expect(await problemOf(await withList(({ documents }) => change(documents)))).toBe('damaged');
	});

	it('when a byte changed, a file is missing or one was added', async () => {
		const changed = repacked((_, files) => void files.set('projects/Plans/table.csv', new Uint8Array(12)));
		const gone = repacked((_, files) => void files.delete('projects/Plans/table.csv'));
		const added = repacked((_, files) => void files.set('projects/Plans/added.md', new Uint8Array(1)));
		const strayFolder = repacked((manifest, files) => replaceFile(manifest, files, 'projects/Other/added.md', 'x'));
		const twice = repacked((manifest) => void manifest.files.push(manifest.files[0]));
		for (const file of await Promise.all([changed, gone, added, strayFolder, twice]))
			expect(await problemOf(file)).toBe('damaged');
	});

	it('when its format is newer, older than any known, or not one', async () => {
		const withManifest = (fields: object) => repacked((manifest) => void Object.assign(manifest, fields));
		expect(await problemOf(await withManifest({ format: 2 }))).toBe('newer-format');
		for (const fields of [
			{ format: 0 },
			{ format: '1' },
			{ kind: 'other' },
			{ extra: 1 },
			{ createdAt: '2026-19-39T10:00:00Z' },
		])
			expect(await problemOf(await withManifest(fields))).toBe('damaged');
		const newerProject = await repacked((manifest, files) =>
			replaceFile(manifest, files, PROJECT_FILE, JSON.stringify({ kind: 'portable-project', format: 2 })),
		);
		expect(await problemOf(newerProject)).toBe('newer-format');
	});

	it('when it is something else, cut off or too large', async () => {
		const { storage } = inMemory();
		await fill(storage, 'Plans');
		const { file } = await created({ storage });
		const other = createStoredZip(new Date());
		other.add('photo.jpg', PIXELS);
		expect(await problemOf(other.finish())).toBe('not-a-backup');
		expect(await problemOf(new Blob(['plain text that is no archive']))).toBe('not-a-backup');
		expect(await problemOf(file.slice(0, file.size - 100))).toBe('damaged');
		expect(await problemOf(file, { limits: { ...BACKUP_LIMITS, files: 4 } })).toBe('too-large');
		expect(await problemOf(file, { limits: { ...BACKUP_LIMITS, fileBytes: 20 } })).toBe('too-large');
		const stop = new AbortController();
		expect(await problemOf(file, { signal: stop.signal, onProgress: () => stop.abort() })).toBe('cancelled');
	});
});

describe('restoring', () => {
	async function backedUp() {
		const { disk, storage, reopen } = await inFolder();
		const { id, documents } = await fill(storage, 'Plans');
		const [{ project }] = (await opened((await created({ storage })).file)).projects;
		return { disk, storage, reopen, id, documents, project };
	}

	it('never touches a project that is already there, also a damaged one, and can put a copy beside it', async () => {
		const { disk, storage, id, documents, project } = await backedUp();
		const { revision } = accepted(await storage.readDocument(documents[0]));
		accepted(await storage.saveDocument(documents[0], 'newer work', revision));
		const before = disk.contents();
		const taken = { status: 'refused', reason: 'identity-taken', stored: 'unchanged' };
		expect(await restoreFromBackup({ project, storage })).toEqual(taken);
		expect(disk.contents()).toEqual(before);

		const copy = await restoreFromBackup({ project, storage, separateAs: 'Plans (backup)' });
		if (copy.status !== 'restored') throw new Error(copy.status);
		expect(copy.project).not.toBe(id);
		expect(disk.contents()).toMatchObject(before);
		expect((await everythingIn(storage, copy.project)).texts).toEqual(TEXTS);
		expect((await everythingIn(storage, id)).texts['notes/plan.md']).toBe('newer work');

		disk.put('Mine/projects/Plans/project.json', '{ half');
		expect(await restoreFromBackup({ project, storage })).toEqual(taken);
	});

	it('takes back what it wrote when the disk is full or the person cancels', async () => {
		const { project } = await backedUp();
		const { disk, storage } = await inFolder();
		const before = disk.contents();
		Object.assign(disk, { failWritesWith: 'QuotaExceededError', failOnly: /chart\.png$/ });
		expect(await restoreFromBackup({ project, storage })).toEqual({
			status: 'refused',
			reason: 'no-space',
			stored: 'unchanged',
		});
		disk.failWritesWith = null;
		const stop = new AbortController();
		const seen: number[] = [];
		const onProgress = ({ done }: { done: number }) => {
			if (seen.push(done) === 2) stop.abort();
		};
		expect(await restoreFromBackup({ project, storage, signal: stop.signal, onProgress })).toEqual({
			status: 'cancelled',
		});
		expect(seen).toEqual([1, 2]);
		expect(disk.contents()).toEqual({ ...before, 'Mine/projects/': '' });
	});

	it('is all or not listed, wherever the page ends, and can be done again', async () => {
		const { project } = await backedUp();
		let finished = false;
		let steps = 0;
		for (; !finished; steps++) {
			const { disk, storage, reopen } = await inFolder();
			disk.changes = 0;
			disk.changesUntilCrash = steps;
			finished = (await restoreFromBackup({ project, storage })).status === 'restored';
			disk.changesUntilCrash = Number.POSITIVE_INFINITY;
			const later = reopen();
			const [found, ...more] = accepted(await later.projects());
			expect(more).toEqual([]);
			if (found?.state === 'damaged') accepted(await later.restoreProject(project.id));
			else if (!found) expect((await restoreFromBackup({ project, storage: later })).status).toBe('restored');
			expect((await everythingIn(later, project.id)).texts).toEqual(TEXTS);
		}
		expect(steps).toBeGreaterThan(10);
	});

	it('lets other work go on, and gives way to a project that arrived meanwhile', async () => {
		const { project } = await backedUp();
		const { storage } = await inFolder();
		const arrived = storage.placeProject(project);
		const other = await storage.createProject({ id: newProjectId(), name: 'Plans' });
		const second = await storage.placeProject({ ...project, documents: [], assets: [] });
		expect([refusalOf(other), refusalOf(second), refusalOf(await arrived)]).toEqual(['done', 'done', 'identity-taken']);
		const names = accepted(await storage.projects());
		expect(names.map(({ state }) => state)).toEqual(['ready', 'ready']);
	});

	it('refuses a file that changed after it was checked', async () => {
		const { project } = await backedUp();
		const { files, storage } = inMemory();
		const before = files.contents();
		const [first, ...rest] = project.documents;
		const swapped = { ...project, documents: [{ ...first, content: new Blob(['swapped']) }, ...rest] };
		expect(await restoreFromBackup({ project: swapped, storage })).toMatchObject({
			reason: 'damaged',
			stored: 'unchanged',
		});
		expect(files.contents()).toEqual(before);
	});
});

it('puts no name or path into a refusal', async () => {
	const { storage } = inMemory(new MemoryFiles({ maxBytes: 1500 }));
	const { storage: source } = inMemory();
	await fill(source, 'Secret plans', { 'secret.md': 'x'.repeat(2000) });
	const { file } = await created({ storage: source });
	const [{ project }] = (await opened(file)).projects;
	const answers = [
		await restoreFromBackup({ project, storage }),
		await openBackup(file.slice(0, 400)),
		await createBackup({ storage: source, limits: { ...BACKUP_LIMITS, bytes: 10 } }),
	];
	expect(answers[0]).toMatchObject({ reason: 'no-space' });
	expect(inspect(answers, { depth: null })).not.toMatch(/secret/i);
});

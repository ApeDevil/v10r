import { inspect } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import type { WriteFault } from './file-storage.ts';
import { newAssetId, newDocumentId, newProjectId, newWorkspaceId, newWriterId } from './identity.ts';
import { createMemoryStorage, MemoryFiles, type MemoryStorageOptions } from './memory-storage.ts';
import { beginSave, editDocument, openedDocument, reconcileDocument, saveStatus, settleSave } from './save-state.ts';
import { STORAGE_OPERATIONS, type StorageOperation } from './storage.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';
import { describeWorkspaceStorage } from './storage-contract.fixture.ts';

const opened = (options: Partial<MemoryStorageOptions> = {}) => {
	const shared = { workspace: newWorkspaceId(), files: new MemoryFiles(), ...options };
	return { ...shared, storage: createMemoryStorage(shared), another: () => createMemoryStorage(shared) };
};

describeWorkspaceStorage('memory', async () => {
	const { storage, another } = opened();
	return { storage, reopen: async () => another() };
});

describeWorkspaceStorage('memory without optional operations', async () => {
	const { storage } = opened({ operations: ['create-project', 'create-document', 'save-document'] });
	return { storage };
});

async function withDocument(options: Partial<MemoryStorageOptions> = {}) {
	const context = opened(options);
	const ref = { project: newProjectId(), document: newDocumentId() };
	accepted(await context.storage.createProject({ id: ref.project, name: 'Private plans' }));
	const revision = accepted(
		await context.storage.createDocument(ref.project, { id: ref.document, path: 'plan.md' }, 'first'),
	);
	return { ...context, ref, revision };
}

const READING_OPERATIONS = ['read-history', 'find-moved', 'check-document'] as const satisfies StorageOperation[];
const isWriting = (
	operation: StorageOperation,
): operation is Exclude<StorageOperation, (typeof READING_OPERATIONS)[number]> =>
	!(READING_OPERATIONS as readonly StorageOperation[]).includes(operation);

describe('failed saves', () => {
	let fault: WriteFault | null = null;
	const withFault = async (next: WriteFault) => {
		fault = null;
		const context = await withDocument({ fault: () => fault });
		fault = next;
		return context;
	};

	it.each([
		'no-space',
		'access-lost',
		'failed',
	] as const)('keeps the stored text and the typed text on %s', async (reason) => {
		const { storage, ref, files } = await withFault({ when: 'before', reason });
		const before = files.contents();
		const typed = editDocument(openedDocument(accepted(await storage.readDocument(ref)), 'stored'), 'second');
		const sending = beginSave(typed);
		if (!sending) throw new Error('nothing was sent');
		const failed = settleSave(sending, await storage.saveDocument(ref, sending.content, sending.revision));
		expect([saveStatus(failed), failed.content]).toEqual(['failed', 'second']);
		expect(files.contents()).toEqual(before);

		fault = null;
		const retried = beginSave(failed);
		if (!retried) throw new Error('nothing was sent again');
		const saved = settleSave(retried, await storage.saveDocument(ref, retried.content, retried.revision));
		expect(saveStatus(saved)).toBe('saved');
		expect(accepted(await storage.readDocument(ref)).content).toBe('second');
	});

	it('does not call a save without an answer saved or failed until the document was read again', async () => {
		const { storage, ref } = await withFault({ when: 'answer-lost' });
		const typed = editDocument(openedDocument(accepted(await storage.readDocument(ref)), 'stored'), 'second');
		const sending = beginSave(typed);
		if (!sending) throw new Error('nothing was sent');
		const settled = settleSave(sending, await storage.saveDocument(ref, sending.content, sending.revision));
		expect(saveStatus(settled)).toBe('unconfirmed');
		expect(beginSave(settled)).toBeNull();
		const edited = editDocument(settled, 'third');
		const known = reconcileDocument(edited, accepted(await storage.readDocument(ref)));
		expect([saveStatus(known), known.stored, known.content]).toEqual(['unsaved', 'second', 'third']);
	});

	it.each(STORAGE_OPERATIONS.filter(isWriting))('leaves every file as it was when %s fails', async (operation) => {
		const { storage, ref, revision, files } = await withFault({ when: 'before', reason: 'no-space' });
		fault = null;
		const asset = newAssetId();
		accepted(await storage.addAsset(ref.project, { id: asset, path: 'a.png' }, new Uint8Array(3)));
		const gone = newDocumentId();
		accepted(await storage.createDocument(ref.project, { id: gone, path: 'gone.md' }, ''));
		files.remove('projects/Private plans/gone.md');
		files.put('projects/Private plans/added.md', 'added');
		const [deleted, copied] = [newDocumentId(), newProjectId()];
		const unwanted = accepted(await storage.createDocument(ref.project, { id: deleted, path: 'unwanted.md' }, ''));
		accepted(await storage.deleteDocument({ ...ref, document: deleted }, unwanted));
		accepted(await storage.createProject({ id: copied, name: 'Twice' }));
		files.put('projects/Twice copy/project.json', files.get('projects/Twice/project.json')?.content ?? '');
		const lost = newProjectId();
		accepted(await storage.createProject({ id: lost, name: 'Lost' }));
		accepted(await storage.renameProject(lost, 'Lost plans'));
		files.remove('projects/Lost/project.json');
		fault = { when: 'before', reason: 'no-space' };
		const before = files.contents();
		const attempt = {
			'create-project': () => storage.createProject({ id: newProjectId(), name: 'New' }),
			'place-project': () => storage.placeProject({ id: newProjectId(), name: 'New', documents: [], assets: [] }),
			'rename-project': () => storage.renameProject(ref.project, 'New'),
			'create-document': () => storage.createDocument(ref.project, { id: newDocumentId(), path: 'n.md' }, ''),
			'save-document': () => storage.saveDocument(ref, 'new', revision),
			'move-document': () => storage.moveDocument(ref, 'new.md'),
			'separate-project': () => storage.separateProject(copied, 'Twice copy', { id: newProjectId(), name: 'New' }),
			'delete-document': () => storage.deleteDocument(ref, revision),
			'keep-deleted': () => storage.undeleteDocument({ ...ref, document: deleted }, 'unwanted.md'),
			'adopt-document': () => storage.adoptDocument(ref.project, { id: newDocumentId(), path: 'added.md' }),
			'forget-missing-document': () => storage.forgetMissingDocument({ ...ref, document: gone }),
			'add-asset': () => storage.addAsset(ref.project, { id: newAssetId(), path: 'b.png' }, new Uint8Array(1)),
			'move-asset': () => storage.moveAsset(ref.project, asset, 'c.png'),
			'adopt-asset': () => storage.adoptAsset(ref.project, { id: newAssetId(), path: 'added.md' }),
			'delete-asset': () => storage.deleteAsset(ref.project, asset),
			'keep-recovery': () =>
				storage.keepRecovery(ref.project, {
					document: ref.document,
					writer: newWriterId(),
					base: revision,
					content: 'x',
				}),
			'restore-document': () => storage.restoreDocument({ ...ref, document: gone }, 'x'),
			'restore-project': () => storage.restoreProject(lost),
		}[operation];
		expect(await attempt()).toEqual({ status: 'refused', reason: 'no-space', stored: 'unchanged' });
		expect(files.contents()).toEqual(before);
	});
});

describe('the portable layout', () => {
	it('is ordinary files next to a project file', async () => {
		const { files, workspace, ref } = await withDocument();
		const contents = files.contents();
		expect([...contents.keys()]).toEqual([
			'workspace.json',
			'projects/Private plans/project.json',
			'projects/Private plans/plan.md',
			'projects/Private plans/.workspace/project.json',
		]);
		expect(contents.get('projects/Private plans/plan.md')).toBe('first');
		expect(JSON.parse(contents.get('workspace.json') ?? '')).toEqual({
			kind: 'portable-workspace',
			format: 2,
			id: workspace,
		});
		expect(JSON.parse(contents.get('projects/Private plans/project.json') ?? '')).toEqual({
			kind: 'portable-project',
			format: 1,
			id: ref.project,
			name: 'Private plans',
			documents: [{ id: ref.document, path: 'plan.md' }],
			assets: [],
		});
	});

	it('refuses to open the files of another workspace', () => {
		const { files } = opened();
		expect(() => createMemoryStorage({ workspace: newWorkspaceId(), files })).toThrow('another workspace');
	});

	it('takes a project folder into another workspace with its identities', async () => {
		const source = await withDocument();
		const target = opened();
		for (const [path, text] of source.files.contents()) if (path.startsWith('projects/')) target.files.put(path, text);
		expect(accepted(await target.storage.projects())).toMatchObject([
			{ state: 'ready', id: source.ref.project, name: 'Private plans' },
		]);
		expect(accepted(await target.storage.readDocument(source.ref)).content).toBe('first');
	});

	it('copies a project through the contract alone, keeping identities', async () => {
		const { storage, ref } = await withDocument();
		const target = opened().storage;
		const project = accepted(await storage.openProject(ref.project));
		accepted(await target.createProject(project));
		for (const entry of project.documents) {
			const { content } = accepted(await storage.readDocument({ project: ref.project, document: entry.id }));
			accepted(await target.createDocument(ref.project, entry, content));
		}
		expect(accepted(await target.openProject(ref.project))).toEqual(project);
		expect(accepted(await target.readDocument(ref)).content).toBe('first');
	});

	it('names a folder copied inside the workspace a duplicate and writes to neither', async () => {
		const { storage, files, ref, revision } = await withDocument();
		for (const [path, text] of files.contents())
			if (path.startsWith('projects/')) files.put(path.replace('Private plans', 'Private plans copy'), text);
		const id = ref.project;
		const folders = ['Private plans', 'Private plans copy'];
		expect(accepted(await storage.projects())).toMatchObject([
			{ state: 'duplicate-project', id, name: 'Private plans', folders },
		]);
		expect(refusalOf(await storage.saveDocument(ref, 'second', revision))).toBe('duplicate-project');
		expect(accepted(await storage.readDocument(ref)).content).toBe('first');
	});

	it('makes a copied folder a project of its own, each with its history', async () => {
		const { storage, files, ref, revision } = await withDocument();
		accepted(await storage.saveDocument(ref, 'second', revision));
		for (const [path, text] of files.contents())
			if (path.startsWith('projects/')) files.put(path.replace('Private plans', 'Private plans copy'), text);
		const copy = newProjectId();
		const separate = (folder: string) => storage.separateProject(ref.project, folder, { id: copy, name: 'Mine copy' });
		expect(refusalOf(await separate('elsewhere'))).toBe('missing');
		accepted(await separate('Private plans copy'));
		expect(refusalOf(await separate('Private plans'))).toBe('conflict');
		expect(accepted(await storage.projects())).toMatchObject([
			{ state: 'ready', id: ref.project, name: 'Private plans' },
			{ state: 'ready', id: copy, name: 'Mine copy' },
		]);
		const [{ id }] = accepted(await storage.openProject(copy)).documents;
		expect(id).not.toBe(ref.document);
		for (const document of [ref, { project: copy, document: id }]) {
			const { content, revision } = accepted(await storage.readDocument(document));
			accepted(await storage.saveDocument(document, 'third', revision));
			expect([content, accepted(await storage.earlierRevisions(document)).length]).toEqual(['second', 2]);
		}
	});

	it('works with a project in the workspace folder itself, beside others', async () => {
		const { storage, files, ref } = await withDocument();
		const project = newProjectId();
		const listed = { id: newDocumentId(), path: 'notes/a.md' };
		files.put('notes/a.md', 'here before');
		files.put('.obsidian/settings.json', '{}');
		files.put('photo.png', 'x');
		files.put(
			'project.json',
			JSON.stringify({
				kind: 'portable-project',
				format: 1,
				id: project,
				name: 'Notes',
				documents: [listed],
				assets: [],
			}),
		);
		expect(accepted(await storage.projects()).map((summary) => 'id' in summary && summary.id)).toEqual([
			project,
			ref.project,
		]);
		const contents = accepted(await storage.openProject(project));
		expect([contents.missing, contents.unlisted]).toEqual([[], ['photo.png']]);
		const document = { project, document: listed.id };
		const { content, revision } = accepted(await storage.readDocument(document));
		const saved = accepted(await storage.saveDocument(document, 'changed', revision));
		const moved = accepted(await storage.moveDocument(document, 'b.md'));
		expect([content, files.contents().get('b.md'), saved === moved]).toEqual(['here before', 'changed', false]);
		for (const path of ['workspace.json', 'projects/x.md'])
			expect(refusalOf(await storage.createDocument(project, { id: newDocumentId(), path }, ''))).toBe('path-taken');
	});

	it.each([
		['{"kind":"portable-project","format":2}', { state: 'newer-format' }],
		['{ half', { state: 'damaged', restorable: null }],
	])('shows a project file it cannot use and leaves it alone: %s', async (text, summary) => {
		const { storage, files, ref } = await withDocument();
		files.put('projects/Other/project.json', text);
		expect(accepted(await storage.projects())).toMatchObject([
			{ state: 'ready', id: ref.project, name: 'Private plans' },
			summary,
		]);
		expect(files.contents().get('projects/Other/project.json')).toBe(text);
	});
});

describe('changes made by other programs', () => {
	const FOLDER = 'projects/Private plans';

	it('makes a later save a conflict', async () => {
		const { storage, files, ref, revision } = await withDocument();
		files.put(`${FOLDER}/plan.md`, 'edited elsewhere');
		expect(refusalOf(await storage.saveDocument(ref, 'mine', revision))).toBe('conflict');
		expect(accepted(await storage.readDocument(ref)).content).toBe('edited elsewhere');
	});

	it('reports a file that is not text as damaged', async () => {
		const { storage, files, ref } = await withDocument();
		files.put(`${FOLDER}/plan.md`, new Uint8Array([0xff, 0xfe, 0x00]));
		expect(refusalOf(await storage.readDocument(ref))).toBe('damaged');
	});

	it('reports an asset whose bytes changed as damaged', async () => {
		const { storage, files, ref } = await withDocument();
		const id = newAssetId();
		accepted(await storage.addAsset(ref.project, { id, path: 'a.png' }, new Uint8Array([1])));
		files.put(`${FOLDER}/a.png`, new Uint8Array([2]));
		expect(refusalOf(await storage.readAsset(ref.project, id))).toBe('damaged');
	});

	it('lists what appeared and disappeared, and reconnects a renamed document with its history', async () => {
		const { storage, files, ref, revision } = await withDocument();
		accepted(await storage.saveDocument(ref, 'second', revision));
		files.remove(`${FOLDER}/plan.md`);
		files.put(`${FOLDER}/renamed.md`, 'second');
		const contents = accepted(await storage.openProject(ref.project));
		expect([contents.missing, contents.unlisted]).toEqual([[ref.document], ['renamed.md']]);
		accepted(await storage.adoptDocument(ref.project, { id: ref.document, path: 'renamed.md' }));
		expect(accepted(await storage.readDocument(ref)).content).toBe('second');
		expect(accepted(await storage.earlierRevisions(ref))).toHaveLength(1);
	});

	it('finds where a renamed document and a moved picture went, reading only files of the same size', async () => {
		const { storage, files, ref, revision } = await withDocument();
		const picture = { id: newAssetId(), path: 'a.png' };
		accepted(await storage.saveDocument(ref, 'second', revision));
		accepted(await storage.addAsset(ref.project, picture, new Uint8Array([1, 2])));
		expect(accepted(await storage.findMoved(ref.project))).toEqual([]);
		files.remove(`${FOLDER}/plan.md`);
		files.remove(`${FOLDER}/a.png`);
		expect(accepted(await storage.findMoved(ref.project))).toEqual([]);
		files.put(`${FOLDER}/renamed.md`, 'second');
		files.put(`${FOLDER}/other.md`, 'another text');
		files.put(`${FOLDER}/images/a.png`, new Uint8Array([1, 2]));
		const moved = accepted(await storage.findMoved(ref.project));
		expect(moved).toEqual([
			{ id: picture.id, kind: 'asset', from: 'a.png', to: 'images/a.png', sameContent: true },
			{ id: ref.document, kind: 'document', from: 'plan.md', to: 'renamed.md', sameContent: true },
		]);
		accepted(await storage.adoptAsset(ref.project, { id: picture.id, path: 'images/a.png' }));
		expect([...accepted(await storage.readAsset(ref.project, picture.id))]).toEqual([1, 2]);
	});

	it('moves an asset under its identity, lists one that was found, and forgets one whose file is gone', async () => {
		const { storage, files, ref } = await withDocument();
		const picture = { id: newAssetId(), path: 'a.png' };
		const added = accepted(await storage.addAsset(ref.project, picture, new Uint8Array([1])));
		expect(refusalOf(await storage.moveAsset(ref.project, picture.id, 'plan.md'))).toBe('path-taken');
		expect(refusalOf(await storage.moveAsset(ref.project, picture.id, '../a.png'))).toBe('invalid-path');
		const moved = accepted(await storage.moveAsset(ref.project, picture.id, 'images/A.png'));
		expect(moved).toEqual({ ...added, path: 'images/A.png' });
		expect(accepted(await storage.moveAsset(ref.project, picture.id, 'images/a.png')).path).toBe('images/a.png');
		expect([...files.contents().keys()].filter((path) => path.endsWith('.png'))).toEqual([`${FOLDER}/images/a.png`]);
		files.put(`${FOLDER}/found.jpg`, new Uint8Array([2, 3]));
		const adopt = (id: typeof picture.id) => storage.adoptAsset(ref.project, { id, path: 'found.jpg' });
		expect(refusalOf(await adopt(picture.id))).toBe('identity-taken');
		expect(accepted(await adopt(newAssetId())).bytes).toBe(2);
		files.remove(`${FOLDER}/images/a.png`);
		accepted(await storage.deleteAsset(ref.project, picture.id));
		const { assets, missing, unlisted } = accepted(await storage.openProject(ref.project));
		expect([assets.map(({ path }) => path), missing, unlisted]).toEqual([['found.jpg'], [], []]);
	});

	it('adopts a file whose name is spelled in another Unicode form or ending, under a name that works', async () => {
		const { storage, files, ref } = await withDocument();
		const found = 'Ol.md'.replace('O', 'O\u0308');
		files.put(`${FOLDER}/${found}`, 'text');
		files.put(`${FOLDER}/old.markdown`, 'older');
		const adopt = (path: string, name: string) =>
			storage.adoptDocument(ref.project, { id: newDocumentId(), path }, name);
		expect(refusalOf(await adopt('plan.md', 'old.markdown'))).toBe('path-taken');
		accepted(await adopt(found.normalize('NFC'), found));
		accepted(await adopt('old.md', 'old.markdown'));
		const contents = accepted(await storage.openProject(ref.project));
		expect(contents.documents.map(({ path }) => path)).toEqual(['plan.md', '\u00d6l.md', 'old.md']);
		expect([contents.missing, contents.unlisted]).toEqual([[], []]);
		expect(files.contents().get(`${FOLDER}/\u00d6l.md`)).toBe('text');
	});

	it('forgets a document only once its file is gone', async () => {
		const { storage, files, ref } = await withDocument();
		expect(refusalOf(await storage.forgetMissingDocument(ref))).toBe('conflict');
		files.remove(`${FOLDER}/plan.md`);
		accepted(await storage.forgetMissingDocument(ref));
		expect(accepted(await storage.openProject(ref.project)).documents).toEqual([]);
	});

	it('never writes over a file it did not list', async () => {
		const { storage, files, ref } = await withDocument();
		files.put(`${FOLDER}/theirs.md`, 'theirs');
		const create = storage.createDocument(ref.project, { id: newDocumentId(), path: 'Theirs.md' }, 'mine');
		expect(refusalOf(await create)).toBe('path-taken');
		expect(refusalOf(await storage.moveDocument(ref, 'theirs.md'))).toBe('path-taken');
		expect(files.contents().get(`${FOLDER}/theirs.md`)).toBe('theirs');
	});

	it('counts a damaged recovery copy and keeps it', async () => {
		const { storage, files, ref } = await withDocument();
		const path = `${FOLDER}/.workspace/recovery/${ref.document}/broken.json`;
		files.put(path, '{ half');
		expect(accepted(await storage.recoveryCopies(ref.project))).toEqual({ copies: [], damaged: 1 });
		expect(files.get(path)).toBeDefined();
	});
});

it('bounds history by number and by bytes, and always keeps the latest earlier text', async () => {
	const count = async (options: Partial<MemoryStorageOptions>) => {
		const { storage, ref, revision } = await withDocument(options);
		let expected = revision;
		for (let save = 0; save < 6; save++)
			expected = accepted(await storage.saveDocument(ref, `${save}`.repeat(100), expected));
		return accepted(await storage.earlierRevisions(ref)).length;
	};
	expect(await count({ historyRevisions: 3 })).toBe(3);
	expect(await count({ historyBytes: 250 })).toBe(2);
	expect(await count({ historyBytes: 10 })).toBe(1);
});

it('keeps one earlier revision for saves close together, and every one that was asked for', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	try {
		const { storage, ref, revision } = await withDocument({ historyApartMs: 60_000 });
		let expected = revision;
		const save = async (text: string, afterMs: number, keepReplaced = false) => {
			vi.advanceTimersByTime(afterMs);
			expected = accepted(await storage.saveDocument(ref, `first ${text}`, expected, { keepReplaced }));
		};
		await save('a', 1000);
		await save('ab', 1000);
		await save('abc', 1000);
		await save('abcd', 1000, true);
		await save('abcde', 1000);
		await save('abcdef', 61_000);
		await save('g', 1000);
		const kept = accepted(await storage.earlierRevisions(ref));
		const texts = await Promise.all(kept.map(async (one) => accepted(await storage.readRevision(ref, one.revision))));
		expect(texts).toEqual(['first abcdef', 'first abcde', 'first abc', 'first']);
	} finally {
		vi.useRealTimers();
	}
});

it('keeps a text that disappears at once however soon that is, and never an empty one', async () => {
	const { storage, ref, revision } = await withDocument({ historyApartMs: 60_000 });
	const long = 'words '.repeat(50);
	let expected = revision;
	for (const text of ['', long, `${long}more`, '', 'x'])
		expected = accepted(await storage.saveDocument(ref, text, expected, { keepReplaced: text === 'x' }));
	const kept = accepted(await storage.earlierRevisions(ref));
	const texts = await Promise.all(kept.map(async (one) => accepted(await storage.readRevision(ref, one.revision))));
	expect(texts).toEqual([`${long}more`, 'first']);
});

it('clears deleted documents after a month', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	try {
		const { storage, ref, revision, files } = await withDocument();
		accepted(await storage.deleteDocument(ref, revision));
		vi.advanceTimersByTime(31 * 86_400_000);
		const next = { ...ref, document: newDocumentId() };
		const created = accepted(await storage.createDocument(ref.project, { id: next.document, path: 'b.md' }, ''));
		accepted(await storage.deleteDocument(next, created));
		expect(accepted(await storage.deletedFiles(ref.project)).map(({ path }) => path)).toEqual(['b.md']);
		expect([...files.contents().keys()].filter((path) => path.includes(ref.document))).toEqual([]);
	} finally {
		vi.useRealTimers();
	}
});

it('puts no name, path or text into a refusal', async () => {
	const { storage, files, ref, revision } = await withDocument();
	files.put('projects/Private plans/plan.md', 'SECRET');
	const refusals = [
		await storage.saveDocument(ref, 'SECRET', revision),
		await storage.moveDocument(ref, '../SECRET.md'),
		await storage.createProject({ id: newProjectId(), name: ' SECRET' }),
	];
	expect(refusals.map(refusalOf)).toEqual(['conflict', 'invalid-path', 'invalid-content']);
	expect(inspect(refusals, { depth: null })).not.toMatch(/SECRET|plan/);
});

import { describe, expect, it } from 'vitest';
import { createFileStorage } from './file-storage.ts';
import { createWorkspaceIn } from './folder-connection.ts';
import { createFolderFiles } from './folder-files.ts';
import { PretendDisk } from './folder-handle.fixture.ts';
import { createFolderStorage } from './folder-storage.ts';
import { newDocumentId, newProjectId, type WorkspaceId } from './identity.ts';
import { type ProjectManifest, parseProjectManifest } from './manifest.ts';
import { beginSave, editDocument, openedDocument, reconcileDocument, saveStatus, settleSave } from './save-state.ts';
import type { StorageAnswer, WorkspaceStorage } from './storage.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';
import { createTurnsBetweenTabs } from './workspace-files.ts';

const PROJECT = 'Mine/projects/Plans';
const DOCUMENT = `${PROJECT}/plan.md`;
const MANIFEST = `${PROJECT}/project.json`;
const HELPERS = `${PROJECT}/.workspace`;
const NEW = { id: newDocumentId(), path: 'new.md' };

/** Web Locks as every tab of one site shares them. */
function sharedLocks() {
	const last = new Map<string, Promise<unknown>>();
	const names: string[] = [];
	const request = (name: string, work: () => Promise<unknown>) => {
		names.push(name);
		const turn = (last.get(name) ?? Promise.resolve()).then(work);
		last.set(
			name,
			turn.catch(() => undefined),
		);
		return turn;
	};
	return { names, locks: { request } as unknown as LockManager };
}

async function withDocument({ tearsWrites = false } = {}) {
	const disk = new PretendDisk();
	disk.put('Mine');
	const connection = await createWorkspaceIn(disk.folder('Mine'), 'Mine');
	if (connection.status !== 'connected') throw new Error(connection.status);
	const { folder, workspace } = connection;
	const shared = sharedLocks();
	const tab = (locks: LockManager | undefined = shared.locks) =>
		createFolderStorage(folder, workspace, { maxDocumentBytes: 100_000, historyApartMs: 0 }, locks);
	const storage = tab();
	const ref = { project: newProjectId(), document: newDocumentId() };
	accepted(await storage.createProject({ id: ref.project, name: 'Plans' }));
	const first = accepted(await storage.createDocument(ref.project, { id: ref.document, path: 'plan.md' }, 'first'));
	const revision = accepted(await storage.saveDocument(ref, 'second', first));
	Object.assign(disk, { tearsWrites, changes: 0 });
	return { disk, folder, workspace, tab, storage, ref, revision, shared };
}
type Context = Awaited<ReturnType<typeof withDocument>>;

const historyTexts = async (storage: WorkspaceStorage, ref: Context['ref']) => {
	const kept = accepted(await storage.earlierRevisions(ref));
	return Promise.all(kept.map(async ({ revision }) => accepted(await storage.readRevision(ref, revision))));
};

/** Runs `work` once for each number of changes that reach the disk before the page is gone, until it finishes. */
async function atEveryCrash(
	options: { tearsWrites?: boolean },
	work: (context: Context) => Promise<StorageAnswer<unknown>>,
	check: (context: Context, outcome: { finished: boolean; crashedAfter: number }) => Promise<void>,
) {
	for (let crashedAfter = 0; crashedAfter < 40; crashedAfter++) {
		const context = await withDocument(options);
		context.disk.changesUntilCrash = crashedAfter;
		const finished = (await work(context)).status === 'done';
		const crashed = context.disk.changes > crashedAfter;
		context.disk.changesUntilCrash = Number.POSITIVE_INFINITY;
		await check({ ...context, storage: context.tab() }, { finished, crashedAfter });
		if (!crashed) return crashedAfter;
	}
	throw new Error('The work never finished.');
}

describe('a page that ends in the middle of a save', () => {
	const saveLonger = ({ storage, ref, revision }: Context) => storage.saveDocument(ref, 'third text', revision);

	it('leaves the old or the new document, and the text on its way once it was written down', async () => {
		const seen = new Set<string>();
		const changes = await atEveryCrash({}, saveLonger, async ({ storage, ref }, { finished }) => {
			const { content, revision } = accepted(await storage.readDocument(ref));
			const { state, lastSave } = accepted(await storage.checkDocument(ref));
			seen.add(`${content} ${state} ${lastSave}`);
			if (finished) expect(content).toBe('third text');
			expect(await historyTexts(storage, ref)).toContain('first');
			accepted(await storage.saveDocument(ref, 'after the crash', revision));
			expect(accepted(await storage.checkDocument(ref)).state).toBe('as-saved');
		});
		expect(changes).toBeGreaterThan(3);
		expect([...seen]).toEqual([
			'second as-saved second',
			'second save-unfinished third text',
			'third text as-saved third text',
		]);
	});

	it('recovers the document and the new text where a crash tears the file', async () => {
		const seen = new Set<string>();
		await atEveryCrash({ tearsWrites: true }, saveLonger, async ({ storage, ref }) => {
			const { content, revision } = accepted(await storage.readDocument(ref));
			const { state, lastSave } = accepted(await storage.checkDocument(ref));
			seen.add(`${content} ${state} ${lastSave}`);
			if (content !== 'second') expect(await historyTexts(storage, ref)).toContain('second');
			if (state === 'differs') accepted(await storage.saveDocument(ref, lastSave ?? '', revision));
		});
		expect([...seen]).toEqual([
			'second as-saved second',
			'second no-record null',
			'third differs third text',
			'third text as-saved third text',
		]);
	});

	it.each([
		['creating', ({ storage, ref }: Context) => storage.createDocument(ref.project, NEW, 'new')],
		['moving', ({ storage, ref }: Context) => storage.moveDocument(ref, 'archive/plan.md')],
		['renaming the project', ({ storage, ref }: Context) => storage.renameProject(ref.project, 'Other')],
	])('loses no document while %s', async (_, work) => {
		for (const tearsWrites of [false, true]) {
			await atEveryCrash({ tearsWrites }, work, async ({ storage, ref }) => {
				if (refusalOf(await storage.openProject(ref.project)) === 'damaged')
					accepted(await storage.restoreProject(ref.project));
				expect(accepted(await storage.readDocument(ref)).content).toBe('second');
				expect(accepted(await storage.openProject(ref.project)).missing).toEqual([]);
			});
		}
	});
});

describe('a disk that refuses in the middle of a save', () => {
	it.each([
		['history', /history/],
		['the note of the save', /saves/],
		['the document', /plan\.md$/],
	])('never says saved when it is full at %s, and keeps both texts', async (_, failOnly) => {
		const { disk, storage, ref } = await withDocument();
		Object.assign(disk, { failWritesWith: 'QuotaExceededError', failOnly });
		const typed = editDocument(openedDocument(accepted(await storage.readDocument(ref)), 'stored'), 'third');
		const sending = beginSave(typed);
		if (!sending) throw new Error('nothing was sent');
		const settled = settleSave(sending, await storage.saveDocument(ref, sending.content, sending.revision));
		expect([saveStatus(settled), settled.content, disk.contents()[DOCUMENT]]).toEqual(['failed', 'third', 'second']);
		disk.failWritesWith = null;
		const again = beginSave(settled);
		if (!again) throw new Error('nothing was sent again');
		accepted(await storage.saveDocument(ref, again.content, again.revision));
		expect(await historyTexts(storage, ref)).toEqual(['second', 'first']);
	});

	it('stays done when only clearing old revisions fails', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		let expected = revision;
		for (let save = 0; save < 10; save++) expected = accepted(await storage.saveDocument(ref, `${save}`, expected));
		expect(accepted(await storage.earlierRevisions(ref))).toHaveLength(10);
		disk.whileWriting = (path) => {
			if (path === DOCUMENT)
				Object.assign(disk, { failWritesWith: 'UnknownError', failWhen: 'open', failOnly: /history/ });
		};
		expected = accepted(await storage.saveDocument(ref, 'eleventh', expected));
		expect(accepted(await storage.earlierRevisions(ref))).toHaveLength(11);
		Object.assign(disk, { failWritesWith: null, whileWriting: null });
		accepted(await storage.saveDocument(ref, 'twelfth', expected));
		expect(accepted(await storage.earlierRevisions(ref))).toHaveLength(10);
	});

	it('does not call a save finished when the disk kept something else', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		const save = storage.saveDocument(ref, 'third', revision);
		disk.whileWriting = (path) => {
			if (path !== DOCUMENT) return;
			disk.whileWriting = null;
			const file = disk.find(DOCUMENT);
			if (file?.kind !== 'file') throw new Error('no document');
			let content = file.content;
			Object.defineProperty(file, 'content', {
				get: () => content,
				set: (written: Uint8Array) => {
					content = written.slice(0, 2);
				},
			});
		};
		expect(await save).toEqual({ status: 'refused', reason: 'failed', stored: 'unknown' });
	});
});

describe('access withdrawn during a save', () => {
	it.each([
		['history', 'access-lost', 'unchanged'],
		['plan.md', 'access-lost', 'unchanged'],
	] as const)('while writing %s is refused, and the text is found once access is back', async (at, reason, stored) => {
		const { disk, storage, ref, revision } = await withDocument();
		disk.whileWriting = (path) => {
			if (path.includes(at)) disk.permission = 'prompt';
		};
		const answer = await storage.saveDocument(ref, 'third', revision);
		expect(answer).toEqual({ status: 'refused', reason, stored });
		Object.assign(disk, { permission: 'granted', whileWriting: null });
		expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'second', revision });
		const found = accepted(await storage.checkDocument(ref));
		expect(found.lastSave).toBe(at === 'plan.md' ? 'third' : 'second');
		accepted(await storage.saveDocument(ref, 'third', revision));
	});
});

describe('another program', () => {
	it('wins when it changes the document while a save is being written', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		disk.whileWriting = (path) => {
			if (path === DOCUMENT) disk.put(DOCUMENT, 'theirs');
		};
		const typed = editDocument(openedDocument({ content: 'second', revision }, 'stored'), 'mine');
		const sending = beginSave(typed);
		if (!sending) throw new Error('nothing was sent');
		const answer = await storage.saveDocument(ref, 'mine', revision);
		expect(answer).toEqual({ status: 'refused', reason: 'conflict', stored: 'unchanged' });
		expect(disk.contents()[DOCUMENT]).toBe('theirs');
		const known = reconcileDocument(settleSave(sending, answer), accepted(await storage.readDocument(ref)));
		expect([saveStatus(known), known.content]).toEqual(['conflict', 'mine']);
		expect(accepted(await storage.checkDocument(ref))).toEqual({ state: 'differs', lastSave: 'mine' });
	});

	it('keeps its change when the document is deleted or moved at that moment', async () => {
		for (const change of ['delete', 'move'] as const) {
			const { disk, storage, ref, revision } = await withDocument();
			disk.whileWriting = (path) => {
				if (path === MANIFEST) disk.put(DOCUMENT, 'theirs');
			};
			const answer = await (change === 'delete'
				? storage.deleteDocument(ref, revision)
				: storage.moveDocument(ref, 'moved.md'));
			expect(answer).toEqual({ status: 'refused', reason: 'conflict', stored: 'unknown' });
			expect(disk.contents()[DOCUMENT]).toBe('theirs');
			expect(accepted(await storage.openProject(ref.project)).unlisted).toEqual(['plan.md']);
		}
	});

	it('does not lose its list of files to a save of ours', async () => {
		const { disk, storage, ref } = await withDocument();
		const theirs = disk.contents()[MANIFEST].replace('"Plans"', '"Theirs"');
		disk.whileWriting = (path) => {
			if (path === MANIFEST) disk.put(MANIFEST, theirs);
		};
		expect(await storage.renameProject(ref.project, 'Mine')).toMatchObject({ reason: 'conflict', stored: 'unchanged' });
		expect(accepted(await storage.openProject(ref.project)).name).toBe('Theirs');
	});

	it('cannot push the replaced text out of the history with an old date', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		let expected = revision;
		for (let save = 0; save < 12; save++) expected = accepted(await storage.saveDocument(ref, `${save}`, expected));
		disk.put(DOCUMENT, 'from a backup');
		Object.assign(disk.find(DOCUMENT) ?? {}, { lastModified: 1 });
		const { revision: old } = accepted(await storage.readDocument(ref));
		accepted(await storage.saveDocument(ref, 'mine', old));
		expect(await historyTexts(storage, ref)).toContain('from a backup');
		expect(accepted(await storage.earlierRevisions(ref))).toHaveLength(10);
	});
});

describe('two tabs', () => {
	it('let one of two saves win, and the other learns of it', async () => {
		for (let round = 0; round < 10; round++) {
			const { tab, ref, revision } = await withDocument();
			const tabs = [tab(), tab()];
			const answers = await Promise.all(tabs.map((each, at) => each.saveDocument(ref, `tab ${at}`, revision)));
			expect(answers.map(refusalOf).sort()).toEqual(['conflict', 'done']);
			const winner = answers.findIndex(({ status }) => status === 'done');
			expect(accepted(await tabs[0].readDocument(ref)).content).toBe(`tab ${winner}`);
			expect(accepted(await tabs[1].checkDocument(ref))).toEqual({ state: 'as-saved', lastSave: `tab ${winner}` });
		}
	});

	it('both keep the documents they add at the same time', async () => {
		const { tab, ref } = await withDocument();
		const added = await Promise.all(
			['a.md', 'b.md', 'c.md', 'd.md'].map((path) =>
				tab().createDocument(ref.project, { id: newDocumentId(), path }, path),
			),
		);
		added.forEach(accepted);
		const { documents, unlisted } = accepted(await tab().openProject(ref.project));
		expect([documents.length, unlisted]).toEqual([5, []]);
	});

	it('wait under a name that says nothing about the folder', async () => {
		const { shared, workspace } = await withDocument();
		expect(new Set(shared.names)).toEqual(new Set([`workspace-files:${workspace}`]));
	});

	it('refuse instead of writing without a turn', async () => {
		const { disk, tab, ref, revision } = await withDocument();
		const locks = { request: async () => Promise.reject(new DOMException('', 'InvalidStateError')) };
		const before = disk.contents();
		const answer = await tab(locks as unknown as LockManager).saveDocument(ref, 'third', revision);
		expect(answer).toEqual({ status: 'refused', reason: 'failed', stored: 'unchanged' });
		expect(disk.contents()).toEqual(before);
	});

	it('pass on a fault of the work itself', async () => {
		const turn = createTurnsBetweenTabs('workspace-one' as WorkspaceId, sharedLocks().locks);
		await expect(turn(() => Promise.reject(new RangeError('a bug')))).rejects.toThrow(RangeError);
	});
});

describe('a damaged document', () => {
	const damage = (disk: PretendDisk) => {
		Object.assign(disk.find(DOCUMENT) ?? {}, { content: new Uint8Array([0xff, 0xfe, 0]), lastModified: Date.now() });
	};

	it.each([
		['damaged', damage],
		['missing', (disk: PretendDisk) => disk.delete(DOCUMENT)],
	] as const)('that is %s comes back with the last save or an earlier one', async (state, harm) => {
		const { disk, storage, ref } = await withDocument();
		harm(disk);
		expect(refusalOf(await storage.readDocument(ref))).toBe(state);
		expect(accepted(await storage.checkDocument(ref))).toEqual({ state, lastSave: 'second' });
		expect(await historyTexts(storage, ref)).toEqual(['first']);
		const restored = accepted(await storage.restoreDocument(ref, 'second'));
		expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'second', revision: restored });
		expect(accepted(await storage.checkDocument(ref)).state).toBe('as-saved');
	});

	it('is kept as it was found when it is replaced', async () => {
		const { disk, storage, ref } = await withDocument();
		damage(disk);
		accepted(await storage.restoreDocument(ref, 'second'));
		const kept = accepted(await storage.earlierRevisions(ref));
		expect(kept.map(({ bytes }) => bytes).sort()).toEqual([3, 5]);
		const damaged = kept.find(({ bytes }) => bytes === 3);
		if (!damaged) throw new Error('not kept');
		expect(refusalOf(await storage.readRevision(ref, damaged.revision))).toBe('damaged');
	});

	it('emptied behind our back is named, not taken for the saved text', async () => {
		const { disk, storage, ref } = await withDocument();
		disk.put(DOCUMENT, '');
		expect(accepted(await storage.checkDocument(ref))).toEqual({ state: 'differs', lastSave: 'second' });
	});

	it('is not explained by a damaged note', async () => {
		const { disk, storage, ref } = await withDocument();
		const note = Object.keys(disk.contents()).find((path) => path.includes('/saves/')) ?? '';
		for (const text of ['{ half', disk.contents()[note].replace('second', 'forged')]) {
			disk.put(note, text);
			expect(accepted(await storage.checkDocument(ref))).toEqual({ state: 'no-record', lastSave: null });
		}
	});
});

describe('a damaged project file', () => {
	it.each([
		['cut off', (disk: PretendDisk) => disk.put(MANIFEST, '{ "kind": "port')],
		['gone', (disk: PretendDisk) => disk.delete(MANIFEST)],
	])('that is %s is named and comes back on request with every document', async (_, harm) => {
		const { disk, storage, ref, revision } = await withDocument();
		const before = accepted(await storage.openProject(ref.project));
		harm(disk);
		const found = disk.contents()[MANIFEST];
		const restorable = { id: ref.project, name: 'Plans' };
		expect(accepted(await storage.projects())).toEqual([{ state: 'damaged', restorable }]);
		expect(refusalOf(await storage.saveDocument(ref, 'third', revision))).toBe('damaged');
		expect(disk.contents()[MANIFEST]).toBe(found);
		accepted(await storage.restoreProject(ref.project));
		expect(accepted(await storage.openProject(ref.project))).toEqual(before);
		expect(disk.contents()[`${HELPERS}/project.damaged.json`]).toBe(found);
	});

	it('of a newer format is never replaced by an older list', async () => {
		const { disk, storage, ref, revision } = await withDocument();
		const newer = '{"kind":"portable-project","format":2}';
		disk.put(MANIFEST, newer);
		expect(accepted(await storage.projects())).toEqual([{ state: 'newer-format' }]);
		expect(refusalOf(await storage.saveDocument(ref, 'third', revision))).toBe('newer-format');
		expect(refusalOf(await storage.restoreProject(ref.project))).toBe('missing');
		expect(disk.contents()[MANIFEST]).toBe(newer);
	});
});

describe('a project file in an older format', () => {
	/** A made-up older shape: `title` instead of `name`. Format 1 is the first real one. */
	const parseProject = (text: string) => {
		const found = text.startsWith('{') && text.endsWith('}\n') ? JSON.parse(text) : {};
		if (!('title' in found)) return parseProjectManifest(text);
		const { title, ...rest } = found;
		return { ok: true as const, manifest: { ...rest, name: title } as ProjectManifest, migratedFrom: 1 };
	};
	const toOlder = (disk: PretendDisk) => {
		const older = disk.contents()[MANIFEST].replace('"name"', '"title"');
		disk.put(MANIFEST, older);
		return older;
	};
	const reading = ({ folder, workspace, storage }: Context) =>
		createFileStorage({
			files: createFolderFiles(folder),
			workspace,
			capabilities: { ...storage.capabilities, historyBytes: 1000 },
			parseProject,
		});
	const KEPT = `${HELPERS}/project.format-1.json`;

	it('is only read until the project changes, and then kept beside the new one', async () => {
		const context = await withDocument();
		const older = toOlder(context.disk);
		const storage = reading(context);
		const { revision } = accepted(await storage.readDocument(context.ref));
		accepted(await storage.saveDocument(context.ref, 'third', revision));
		expect(context.disk.contents()[MANIFEST]).toBe(older);
		accepted(await storage.renameProject(context.ref.project, 'Upgraded'));
		expect(context.disk.contents()[KEPT]).toBe(older);
		expect(parseProjectManifest(context.disk.contents()[MANIFEST])).toMatchObject({
			ok: true,
			manifest: { name: 'Upgraded' },
		});
	});

	it.each([
		['the old file cannot be kept', /format-1/],
		['the new file cannot be written', /Plans\/project\.json$/],
	])('stays in place when %s, and the upgrade can be tried again', async (_, failOnly) => {
		const context = await withDocument();
		const older = toOlder(context.disk);
		const storage = reading(context);
		Object.assign(context.disk, { failWritesWith: 'QuotaExceededError', failOnly });
		const failed = await storage.renameProject(context.ref.project, 'Upgraded');
		expect(failed).toEqual({ status: 'refused', reason: 'no-space', stored: 'unchanged' });
		expect(context.disk.contents()[MANIFEST]).toBe(older);
		expect(accepted(await storage.readDocument(context.ref)).content).toBe('second');
		context.disk.failWritesWith = null;
		accepted(await storage.renameProject(context.ref.project, 'Upgraded'));
		expect(context.disk.contents()[KEPT]).toBe(older);
	});

	it('survives a crash at every step, also where a crash tears the file', async () => {
		for (const tearsWrites of [false, true]) {
			for (let crashedAfter = 0; crashedAfter < 12; crashedAfter++) {
				const context = await withDocument({ tearsWrites });
				const older = toOlder(context.disk);
				const storage = reading(context);
				context.disk.changesUntilCrash = crashedAfter;
				await storage.renameProject(context.ref.project, 'Upgraded');
				context.disk.changesUntilCrash = Number.POSITIVE_INFINITY;
				if (refusalOf(await storage.openProject(context.ref.project)) === 'damaged') {
					expect(context.disk.contents()[KEPT]).toBe(older);
					accepted(await storage.restoreProject(context.ref.project));
				}
				expect(accepted(await storage.readDocument(context.ref)).content).toBe('second');
				expect(accepted(await storage.openProject(context.ref.project)).missing).toEqual([]);
			}
		}
	});
});

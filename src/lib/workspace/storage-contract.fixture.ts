import { describe, expect, it } from 'vitest';
import { contentSha256 } from './file-storage.ts';
import {
	type DocumentId,
	newAssetId,
	newDocumentId,
	newProjectId,
	newWriterId,
	type ProjectId,
	type RevisionToken,
} from './identity.ts';
import type { StorageAnswer, StorageOperation, WorkspaceStorage } from './storage.ts';
import { accepted, refusalOf } from './storage-answers.fixture.ts';

export interface StorageUnderContract {
	storage: WorkspaceStorage;
	/** Opens the same stored workspace again, as after closing the page. Left out where nothing outlives the page. */
	reopen?: () => Promise<WorkspaceStorage>;
}

const TEXTS = ['', 'plain', '\uFEFFwith a byte order mark', 'line\r\nends\n', 'Grüße, 日本語, 👩‍🔬\u0000'];

/** Every storage of a portable workspace passes this suite; what it does not support, it has to refuse cleanly. */
export function describeWorkspaceStorage(name: string, open: () => Promise<StorageUnderContract>) {
	async function withProject() {
		const opened = await open();
		const project = newProjectId();
		accepted(await opened.storage.createProject({ id: project, name: 'Research' }));
		return { ...opened, project };
	}

	async function withDocument(content = 'first') {
		const opened = await withProject();
		const document = newDocumentId();
		const revision = accepted(
			await opened.storage.createDocument(opened.project, { id: document, path: 'notes/plan.md' }, content),
		);
		return { ...opened, ref: { project: opened.project, document }, revision };
	}

	const supports = (storage: WorkspaceStorage, operation: StorageOperation) =>
		storage.capabilities.operations.has(operation);

	describe(`${name} keeps the workspace storage contract`, () => {
		it('stores text unchanged', async () => {
			const { storage, ref, revision } = await withDocument();
			let expected = revision;
			for (const text of TEXTS) {
				expected = accepted(await storage.saveDocument(ref, text, expected));
				expect(accepted(await storage.readDocument(ref))).toEqual({ content: text, revision: expected });
			}
		});

		it('refuses a stale save and changes nothing', async () => {
			const { storage, ref, revision } = await withDocument();
			const second = accepted(await storage.saveDocument(ref, 'second', revision));
			expect(await storage.saveDocument(ref, 'stale', revision)).toEqual({
				status: 'refused',
				reason: 'conflict',
				stored: 'unchanged',
			});
			expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'second', revision: second });
		});

		it('lets one of two simultaneous saves win and refuses the other', async () => {
			const { storage, ref, revision } = await withDocument();
			const answers = await Promise.all(
				['left', 'right'].map((content) => storage.saveDocument(ref, content, revision)),
			);
			expect(answers.map(refusalOf).sort()).toEqual(['conflict', 'done']);
			const winner = answers.findIndex((answer) => answer.status === 'done');
			expect(accepted(await storage.readDocument(ref)).content).toBe(['left', 'right'][winner]);
		});

		it('gives a new revision to every save, also when the text returns to an earlier one', async () => {
			const { storage, ref, revision } = await withDocument('same');
			const changed = accepted(await storage.saveDocument(ref, 'other', revision));
			const returned = accepted(await storage.saveDocument(ref, 'same', changed));
			expect(new Set([revision, changed, returned]).size).toBe(3);
			expect(refusalOf(await storage.saveDocument(ref, 'late', revision))).toBe('conflict');
		});

		it('refuses text that UTF-8 cannot carry and text over its limit', async () => {
			const { storage, ref, revision } = await withDocument();
			expect(refusalOf(await storage.saveDocument(ref, 'half \uD83D', revision))).toBe('invalid-content');
			const tooLong = 'x'.repeat(storage.capabilities.maxDocumentBytes + 1);
			expect(refusalOf(await storage.saveDocument(ref, tooLong, revision))).toBe('too-large');
			expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'first', revision });
		});

		it('refuses unsafe, taken and colliding paths and used identities', async () => {
			const { storage, project, ref } = await withDocument();
			const create = async (path: string, id: DocumentId = newDocumentId()) =>
				refusalOf(await storage.createDocument(project, { id, path }, 'new'));
			for (const path of ['../outside.md', '/etc/passwd.md', '.hidden.md', 'aux.txt', 'project.json', 'a.exe'])
				expect(await create(path)).toBe('invalid-path');
			for (const path of ['notes/plan.md', 'Notes/PLAN.md', 'notes/plan.md/part.md'])
				expect(await create(path)).toBe('path-taken');
			expect(await create('notes/other.md', ref.document)).toBe('identity-taken');
			expect(accepted(await storage.openProject(project)).documents).toEqual([
				{ id: ref.document, path: 'notes/plan.md' },
			]);
			expect(accepted(await storage.readDocument(ref)).content).toBe('first');
		});

		it('keeps identity and content when a document moves', async ({ skip }) => {
			const { storage, project, ref } = await withDocument();
			if (!supports(storage, 'move-document')) return skip();
			const revision = accepted(await storage.moveDocument(ref, 'archive/plan.md'));
			expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'first', revision });
			accepted(await storage.moveDocument(ref, 'archive/Plan.md'));
			expect(accepted(await storage.readDocument(ref)).content).toBe('first');
			const contents = accepted(await storage.openProject(project));
			expect(contents.documents).toEqual([{ id: ref.document, path: 'archive/Plan.md' }]);
			expect([contents.missing, contents.unlisted]).toEqual([[], []]);
		});

		it('deletes only the revision the person saw', async ({ skip }) => {
			const { storage, project, ref, revision } = await withDocument();
			if (!supports(storage, 'delete-document')) return skip();
			const second = accepted(await storage.saveDocument(ref, 'second', revision));
			expect(refusalOf(await storage.deleteDocument(ref, revision))).toBe('conflict');
			expect(accepted(await storage.readDocument(ref)).content).toBe('second');
			accepted(await storage.deleteDocument(ref, second));
			expect(refusalOf(await storage.readDocument(ref))).toBe('missing');
			expect(accepted(await storage.openProject(project)).documents).toEqual([]);
		});

		it('brings a deleted document back with its history, beside what took its place', async ({ skip }) => {
			const { storage, project, ref, revision } = await withDocument();
			if (!supports(storage, 'keep-deleted') || !supports(storage, 'read-history')) return skip();
			const second = accepted(await storage.saveDocument(ref, 'second', revision));
			accepted(await storage.deleteDocument(ref, second));
			expect(accepted(await storage.deletedFiles(project))).toEqual([
				{ kind: 'document', id: ref.document, path: 'notes/plan.md', deletedAt: expect.any(Number) },
			]);
			accepted(await storage.createDocument(project, { id: newDocumentId(), path: 'notes/plan.md' }, 'new'));
			expect(refusalOf(await storage.undeleteDocument(ref, 'notes/plan.md'))).toBe('path-taken');
			accepted(await storage.undeleteDocument(ref, 'notes/plan 2.md'));
			expect(accepted(await storage.readDocument(ref)).content).toBe('second');
			const [earlier] = accepted(await storage.earlierRevisions(ref));
			expect(accepted(await storage.readRevision(ref, earlier.revision))).toBe('first');
			expect(accepted(await storage.deletedFiles(project))).toEqual([]);
			expect(accepted(await storage.openProject(project)).unlisted).toEqual([]);
		});

		it('keeps earlier revisions, newest first', async ({ skip }) => {
			const { storage, ref, revision } = await withDocument();
			if (!supports(storage, 'read-history')) return skip();
			const second = accepted(await storage.saveDocument(ref, 'second', revision));
			accepted(await storage.saveDocument(ref, 'third', second));
			const earlier = accepted(await storage.earlierRevisions(ref));
			expect(earlier).toHaveLength(2);
			const texts = await Promise.all(
				earlier.map(async (entry) => accepted(await storage.readRevision(ref, entry.revision))),
			);
			expect(texts).toEqual(['second', 'first']);
			expect(refusalOf(await storage.readRevision(ref, 'never-issued' as RevisionToken))).toBe('missing');
		});

		it('keeps one recovery copy per writer and leaves the document alone', async ({ skip }) => {
			const { storage, project, ref, revision } = await withDocument();
			if (!supports(storage, 'keep-recovery')) return skip();
			const [mine, theirs] = [newWriterId(), newWriterId()];
			const copy = { document: ref.document, base: revision };
			accepted(await storage.keepRecovery(project, { ...copy, writer: mine, content: 'older' }));
			accepted(await storage.keepRecovery(project, { ...copy, writer: mine, content: 'mine' }));
			accepted(await storage.keepRecovery(project, { ...copy, writer: theirs, content: 'theirs' }));
			const found = accepted(await storage.recoveryCopies(project));
			expect(found.copies.map(({ content }) => content).sort()).toEqual(['mine', 'theirs']);
			accepted(await storage.dropRecovery(ref, mine));
			expect(accepted(await storage.recoveryCopies(project)).copies).toEqual([
				{ ...copy, writer: theirs, content: 'theirs' },
			]);
			expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'first', revision });
		});

		it('recognizes a finished save', async ({ skip }) => {
			const { storage, ref, revision } = await withDocument();
			if (!supports(storage, 'check-document')) return skip();
			expect(accepted(await storage.checkDocument(ref))).toEqual({ state: 'no-record', lastSave: null });
			accepted(await storage.saveDocument(ref, 'second', revision));
			expect(accepted(await storage.checkDocument(ref))).toEqual({ state: 'as-saved', lastSave: 'second' });
		});

		it('restores nothing over what can be read', async ({ skip }) => {
			const { storage, project, ref, revision } = await withDocument();
			if (!supports(storage, 'restore-document') || !supports(storage, 'restore-project')) return skip();
			expect(refusalOf(await storage.restoreDocument(ref, 'other'))).toBe('conflict');
			expect(refusalOf(await storage.restoreProject(project))).toBe('conflict');
			expect(refusalOf(await storage.restoreProject(newProjectId()))).toBe('missing');
			expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'first', revision });
		});

		it('returns assets byte for byte and never replaces one', async ({ skip }) => {
			const { storage, project } = await withProject();
			if (!supports(storage, 'add-asset')) return skip();
			const id = newAssetId();
			const bytes = new Uint8Array([0, 255, 137, 80, 13, 10]);
			const entry = accepted(await storage.addAsset(project, { id, path: 'images/chart.png' }, bytes));
			expect(entry.bytes).toBe(6);
			expect([...accepted(await storage.readAsset(project, id))]).toEqual([...bytes]);
			expect(refusalOf(await storage.addAsset(project, { id, path: 'images/new.png' }, bytes))).toBe('identity-taken');
			const other = { id: newAssetId(), path: 'images/chart.png' };
			expect(refusalOf(await storage.addAsset(project, other, bytes))).toBe('path-taken');
			expect(accepted(await storage.openProject(project)).assets).toEqual([entry]);
		});

		it('brings a deleted picture back beside what took its place', async ({ skip }) => {
			const { storage, project } = await withDocument();
			if (!supports(storage, 'keep-deleted') || !supports(storage, 'delete-asset')) return skip();
			const [id, other] = [newAssetId(), newAssetId()];
			accepted(await storage.addAsset(project, { id, path: 'chart.png' }, new Uint8Array([1, 2])));
			accepted(await storage.deleteAsset(project, id));
			expect(refusalOf(await storage.readAsset(project, id))).toBe('missing');
			expect(accepted(await storage.deletedFiles(project))).toEqual([
				{ kind: 'asset', id, path: 'chart.png', deletedAt: expect.any(Number) },
			]);
			accepted(await storage.addAsset(project, { id: other, path: 'chart.png' }, new Uint8Array([3])));
			expect(refusalOf(await storage.undeleteAsset(project, id, 'chart.png'))).toBe('path-taken');
			accepted(await storage.undeleteAsset(project, id, 'chart 2.png'));
			expect([...accepted(await storage.readAsset(project, id))]).toEqual([1, 2]);
			expect(accepted(await storage.deletedFiles(project))).toEqual([]);
		});

		it('measures the files of a project without changing it', async () => {
			const { storage, project, ref, revision } = await withDocument('Grüße');
			const before = accepted(await storage.openProject(project));
			const { files, helperBytes } = accepted(await storage.measureProject(project));
			expect(files).toEqual([{ kind: 'document', path: 'notes/plan.md', bytes: 7 }]);
			accepted(await storage.saveDocument(ref, 'a longer text', revision));
			const grown = accepted(await storage.measureProject(project));
			expect(grown.files).toEqual([{ kind: 'document', path: 'notes/plan.md', bytes: 13 }]);
			if (supports(storage, 'read-history')) expect(grown.helperBytes).toBeGreaterThan(helperBytes);
			expect(accepted(await storage.openProject(project))).toEqual(before);
			expect(refusalOf(await storage.measureProject(newProjectId()))).toBe('missing');
		});

		it('keeps projects apart', async () => {
			const { storage, ref } = await withDocument();
			const other: ProjectId = newProjectId();
			accepted(await storage.createProject({ id: other, name: 'Research' }));
			accepted(await storage.createDocument(other, { id: ref.document, path: 'notes/plan.md' }, 'copy'));
			expect(accepted(await storage.readDocument(ref)).content).toBe('first');
			expect(refusalOf(await storage.createProject({ id: other, name: 'Again' }))).toBe('identity-taken');
			expect(accepted(await storage.projects())).toMatchObject([
				{ state: 'ready', id: ref.project, name: 'Research' },
				{ state: 'ready', id: other, name: 'Research' },
			]);
		});

		it('places a whole project, or nothing of it', async ({ skip }) => {
			const { storage, project } = await withProject();
			if (!supports(storage, 'place-project')) return skip();
			const placed = async <Id>(id: Id, path: string, text: string) => {
				const bytes = new TextEncoder().encode(text);
				return { id, path, content: new Blob([bytes]), sha256: await contentSha256(bytes) };
			};
			const whole = {
				id: newProjectId(),
				name: 'Research',
				documents: [
					await placed(newDocumentId(), 'notes/plan.md', '\uFEFFplan'),
					await placed(newDocumentId(), 'a.md', ''),
				],
				assets: [await placed(newAssetId(), 'images/chart.png', 'pixels')],
			};
			const [first, second] = whole.documents;
			const before = accepted(await storage.projects());
			const attempt = async (change: Partial<typeof whole>) =>
				refusalOf(await storage.placeProject({ ...whole, ...change }));
			expect(await attempt({ id: project })).toBe('identity-taken');
			expect(await attempt({ documents: [first, { ...second, id: first.id }] })).toBe('identity-taken');
			expect(await attempt({ documents: [first, { ...second, path: 'Notes/PLAN.md' }] })).toBe('path-taken');
			expect(await attempt({ documents: [first, { ...second, path: '../outside.md' }] })).toBe('invalid-path');
			expect(await attempt({ documents: [first, { ...second, sha256: first.sha256 }] })).toBe('damaged');
			expect(await attempt({ name: ' ' })).toBe('invalid-content');
			const stop = new AbortController();
			const cancelled = storage.placeProject(whole, { signal: stop.signal, onPlaced: () => stop.abort() });
			expect(accepted(await cancelled)).toBeNull();
			expect(accepted(await storage.projects())).toEqual(before);

			expect(accepted(await storage.placeProject(whole, { beforeListing: async () => false }))).toBeNull();
			expect(accepted(await storage.projects())).toEqual(before);

			expect(accepted(await storage.placeProject(whole))).toBe(whole.id);
			const contents = accepted(await storage.openProject(whole.id));
			expect(contents).toMatchObject({ name: 'Research', missing: [], unlisted: [] });
			expect(contents.documents).toEqual(whole.documents.map(({ id, path }) => ({ id, path })));
			expect(accepted(await storage.readDocument({ project: whole.id, document: first.id })).content).toBe(
				'\uFEFFplan',
			);
			expect(accepted(await storage.readAsset(whole.id, whole.assets[0].id))).toHaveLength(6);
			expect(await attempt({})).toBe('identity-taken');
		});

		it('places a document with its earlier revisions, of which it keeps the newest', async ({ skip }) => {
			const { storage } = await withProject();
			if (!supports(storage, 'place-project') || !supports(storage, 'read-history')) return skip();
			const { historyRevisions } = storage.capabilities;
			const placed = async (text: string) => {
				const bytes = new TextEncoder().encode(text);
				return { content: new Blob([bytes]), sha256: await contentSha256(bytes) };
			};
			const drafts = Array.from({ length: historyRevisions + 2 }, (_, at) => (at % 3 === 0 ? 'same' : `draft ${at}`));
			const id = newDocumentId();
			const project = newProjectId();
			const plan = { id, path: 'plan.md', ...(await placed('final')), earlier: await Promise.all(drafts.map(placed)) };
			accepted(await storage.placeProject({ id: project, name: 'Research', documents: [plan], assets: [] }));
			const ref = { project, document: id };
			const kept = async () => {
				const revisions = accepted(await storage.earlierRevisions(ref));
				return Promise.all(revisions.map(async ({ revision }) => accepted(await storage.readRevision(ref, revision))));
			};
			const newestFirst = drafts.toReversed();
			expect(await kept()).toEqual(newestFirst.slice(0, historyRevisions));
			const { content, revision } = accepted(await storage.readDocument(ref));
			expect(content).toBe('final');
			accepted(await storage.saveDocument(ref, 'next', revision));
			expect(await kept()).toEqual(['final', ...newestFirst].slice(0, historyRevisions));
			expect(accepted(await storage.openProject(project)).unlisted).toEqual([]);
		});

		it('finds everything again after reopening', async ({ skip }) => {
			const { storage, reopen, ref, revision } = await withDocument();
			if (!reopen) return skip();
			const saved = accepted(await storage.saveDocument(ref, 'kept', revision));
			const again = await reopen();
			expect(again.workspace).toBe(storage.workspace);
			expect(accepted(await again.readDocument(ref))).toEqual({ content: 'kept', revision: saved });
			expect(refusalOf(await again.saveDocument(ref, 'stale', revision))).toBe('conflict');
		});

		it('refuses every operation it does not list, and changes nothing', async () => {
			const { storage, project, ref, revision } = await withDocument();
			const attempts: Record<StorageOperation, () => Promise<StorageAnswer<unknown>>> = {
				'create-project': () => storage.createProject({ id: newProjectId(), name: 'Other' }),
				'place-project': () => storage.placeProject({ id: newProjectId(), name: 'Other', documents: [], assets: [] }),
				'rename-project': () => storage.renameProject(project, 'Other'),
				'create-document': () => storage.createDocument(project, { id: newDocumentId(), path: 'b.md' }, ''),
				'save-document': () => storage.saveDocument(ref, 'changed', revision),
				'move-document': () => storage.moveDocument(ref, 'c.md'),
				'separate-project': () => storage.separateProject(project, 'Research', { id: newProjectId(), name: 'Other' }),
				'delete-document': () => storage.deleteDocument(ref, revision),
				'keep-deleted': () => storage.deletedFiles(project),
				'adopt-document': () => storage.adoptDocument(project, { id: newDocumentId(), path: 'd.md' }),
				'forget-missing-document': () => storage.forgetMissingDocument(ref),
				'add-asset': () => storage.addAsset(project, { id: newAssetId(), path: 'e.png' }, new Uint8Array(1)),
				'find-moved': () => storage.findMoved(project),
				'move-asset': () => storage.moveAsset(project, newAssetId(), 'f.png'),
				'adopt-asset': () => storage.adoptAsset(project, { id: newAssetId(), path: 'e.png' }),
				'delete-asset': () => storage.deleteAsset(project, newAssetId()),
				'read-history': () => storage.earlierRevisions(ref),
				'keep-recovery': () => storage.recoveryCopies(project),
				'check-document': () => storage.checkDocument(ref),
				'restore-document': () => storage.restoreDocument(ref, 'restored'),
				'restore-project': () => storage.restoreProject(project),
			};
			const before = accepted(await storage.openProject(project));
			for (const [operation, attempt] of Object.entries(attempts)) {
				if (supports(storage, operation as StorageOperation)) continue;
				expect([operation, await attempt()]).toEqual([
					operation,
					{ status: 'refused', reason: 'unsupported', stored: 'unchanged' },
				]);
			}
			expect(accepted(await storage.openProject(project))).toEqual(before);
			expect(accepted(await storage.readDocument(ref))).toEqual({ content: 'first', revision });
		});
	});
}

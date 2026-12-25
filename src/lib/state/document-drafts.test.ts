import { describe, expect, it } from 'vitest';
import { createDocumentAutosave } from './document-autosave.ts';
import { createDocumentDrafts, removeUserDocumentDrafts, userDocumentDraftFiles } from './document-drafts.ts';

function memoryStorage(): Storage {
	const entries = new Map<string, string>();
	return {
		get length() {
			return entries.size;
		},
		key: (index) => [...entries.keys()][index] ?? null,
		getItem: (key) => entries.get(key) ?? null,
		setItem: (key, value) => void entries.set(key, value),
		removeItem: (key) => void entries.delete(key),
		clear: () => entries.clear(),
	};
}

const isText = (content: unknown): content is string => typeof content === 'string';
const slot = (writerId: string, over: { userId?: string; fileId?: string; namespace?: string } = {}) => ({
	namespace: 'note',
	userId: 'ada',
	fileId: 'file',
	writerId,
	accepts: isText,
	...over,
});

describe('document draft slots', () => {
	it("a writer's write and clear never touch another writer's draft of the same document", () => {
		const storage = memoryStorage();
		const [a, b] = ['tab-a', 'tab-b'].map((id) => createDocumentDrafts(() => storage, slot(id)));
		a.write(3, 'from a');
		b.write(4, 'from b');
		b.clear();
		expect(b.list()).toMatchObject([{ version: 3, content: 'from a' }]);
		a.clear();
		expect(storage.length).toBe(0);
	});

	it('offers sibling drafts of this user and document only, newest first, and skips malformed slots', () => {
		const storage = memoryStorage();
		const write = (key: string, value: unknown) => storage.setItem(key, JSON.stringify(value));
		write('v10r:note-draft:ada:file:old', { version: 1, content: 'old', updatedAt: 1 });
		write('v10r:note-draft:ada:file:new', { version: 2, content: 'new', updatedAt: 2 });
		write('v10r:note-draft:ada:file:foreign-shape', { version: 2, content: { cells: 1 }, updatedAt: 3 });
		write('v10r:note-draft:ada:file2:x', { version: 2, content: 'other document', updatedAt: 3 });
		write('v10r:note-draft:adalovelace:file:x', { version: 2, content: 'other user', updatedAt: 3 });
		storage.setItem('v10r:note-draft:ada:file:broken', '{');
		const mine = createDocumentDrafts(() => storage, slot('me'));
		mine.write(2, 'mine');
		expect(mine.list().map((draft) => draft.content)).toEqual(['new', 'old']);
	});

	it('discard drops an adopted sibling, never its own slot or a slot of another document', () => {
		const storage = memoryStorage();
		const mine = createDocumentDrafts(() => storage, slot('me'));
		const elsewhere = createDocumentDrafts(() => storage, slot('x', { fileId: 'file2' }));
		mine.write(1, 'mine');
		elsewhere.write(1, 'elsewhere');
		mine.discard('v10r:note-draft:ada:file:me');
		mine.discard('v10r:note-draft:ada:file2:x');
		expect(storage.length).toBe(2);
	});

	it('discard leaves what a tab wrote after its draft was listed', () => {
		const storage = memoryStorage();
		const theirs = createDocumentDrafts(() => storage, slot('theirs'));
		const mine = createDocumentDrafts(() => storage, slot('mine'));
		theirs.write(1, 'listed');
		const [draft] = mine.list();
		theirs.write(1, 'newer');
		mine.discard(draft.key);
		expect(mine.list()).toMatchObject([{ content: 'newer' }]);
		mine.discard(draft.key);
		expect(mine.list()).toEqual([]);
	});

	it('keeps identifiers that contain the separator apart, and sign-out erases exactly one user', () => {
		const storage = memoryStorage();
		createDocumentDrafts(() => storage, slot('w', { userId: 'a:b', fileId: 'c' })).write(1, 'one');
		createDocumentDrafts(() => storage, slot('w', { userId: 'a', fileId: 'b:c' })).write(1, 'two');
		expect(userDocumentDraftFiles(storage, 'note', 'a')).toEqual(new Set(['b:c']));
		removeUserDocumentDrafts(storage, 'note', 'a');
		expect(userDocumentDraftFiles(storage, 'note', 'a').size).toBe(0);
		expect(userDocumentDraftFiles(storage, 'note', 'a:b')).toEqual(new Set(['c']));
	});

	it('a closed tab leaves its unsaved work for the next session, which clears it only by saving it', async () => {
		const storage = memoryStorage();
		const open = (writerId: string, online: boolean) =>
			createDocumentAutosave<string>({
				load: async () => ({ content: 'server', version: 0 }),
				save: async ({ version }) => {
					if (!online) throw new Error('offline');
					return { status: 'saved', version: version + 1 };
				},
				drafts: createDocumentDrafts(() => storage, slot(writerId)),
				apply: () => {},
			});
		const closed = open('closed', false);
		await closed.refresh();
		closed.change('unsaved work');
		await closed.flush();
		const next = open('next', true);
		await next.refresh();
		const [offered] = next.snapshot.recovery;
		expect(offered).toMatchObject({ content: 'unsaved work', version: 0 });
		next.recover(offered);
		expect(storage.length).toBe(1);
		await next.flush();
		expect(next.snapshot).toMatchObject({ unsaved: false, conflict: false });
		expect(storage.length).toBe(0);
	});

	it('a save of recovered work leaves what its first tab typed on, also after a refresh', async () => {
		const storage = memoryStorage();
		const server = { content: 'server', version: 0 };
		const open = (writerId: string, device: Storage = storage) =>
			createDocumentAutosave<string>({
				load: async () => ({ ...server }),
				save: async ({ content }) => ({ status: 'saved', version: Object.assign(server, { content }).version++ + 1 }),
				drafts: createDocumentDrafts(() => device, slot(writerId)),
				apply: () => {},
			});
		const typing = open('typing');
		await typing.refresh();
		typing.change('listed');
		const refused = new Proxy(storage, {
			get: (target, name) =>
				name === 'setItem'
					? () => {
							throw new Error('quota');
						}
					: Reflect.get(target, name),
		});
		const recovering = open('recovering', refused);
		await recovering.refresh();
		recovering.recover(recovering.snapshot.recovery[0]);
		typing.change('newer');
		await recovering.refresh();
		await recovering.flush();
		expect(server.content).toBe('listed');
		const next = open('next');
		await next.refresh();
		expect(next.snapshot.recovery).toMatchObject([{ content: 'newer' }]);
	});

	it('a draft turned back to the stored text is offered while an earlier save can still land', async () => {
		const storage = memoryStorage();
		const server = { content: 'start', version: 0 };
		let land = () => {};
		const open = (writerId: string) =>
			createDocumentAutosave<string>({
				load: async () => ({ ...server }),
				save: ({ content }) =>
					new Promise(() => {
						land = () => Object.assign(server, { content, version: 1 });
					}),
				drafts: createDocumentDrafts(() => storage, slot(writerId)),
				apply: () => {},
			});
		const closed = open('closed');
		await closed.refresh();
		closed.change('wrong');
		void closed.flush();
		await Promise.resolve();
		closed.change('start');
		const next = open('next');
		await next.refresh();
		land();
		await next.refresh();
		expect(next.snapshot.recovery).toMatchObject([{ content: 'start' }]);
	});
});

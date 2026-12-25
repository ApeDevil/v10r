import { describe, expect, it, vi } from 'vitest';
import { createDocumentDrafts, type DocumentDraft } from '#lib/state/document-drafts.ts';
import { type Changes, createKeyedChanges, isChanges, type KeyedPart } from './keyed-changes.ts';
import { sheetStorage } from './sheet-server.ts';

function listOf(parts: Record<string, string>, offered: DocumentDraft<Changes>[] = []) {
	const shown = new Map<string, string>();
	const server = { parts, version: 1 };
	const drafts = { write: vi.fn(), clear: vi.fn(), discard: vi.fn(), list: () => offered };
	const list = createKeyedChanges({
		load: async () => structuredClone(server),
		async save(changed, version) {
			if (version !== server.version) return { status: 'conflict' };
			server.parts = Object.fromEntries(
				Object.entries({ ...server.parts, ...changed }).filter((entry): entry is [string, string] => entry[1] !== null),
			);
			return { status: 'saved', version: ++server.version };
		},
		drafts,
		read: (key) => shown.get(key) ?? null,
		keys: () => shown.keys(),
		write(changed: Map<string, KeyedPart>) {
			for (const [key, part] of changed) {
				if (part === null) shown.delete(key);
				else shown.set(key, part);
			}
		},
	});
	const change = (key: string, part: KeyedPart) => {
		list.type(key, part);
		list.commit();
	};
	const elsewhere = (key: string, part: string) => {
		server.parts = { ...server.parts, [key]: part };
		server.version++;
	};
	return { list, server, drafts, shown, change, elsewhere };
}

describe('keyed changes', () => {
	it('save an emptied part as removed', async () => {
		const { list, server, change } = listOf({ a: 'one', b: 'two' });
		await list.refresh();
		change('a', null);
		await list.flush();
		expect(server.parts).toEqual({ b: 'two' });
		expect(list.snapshot.unsaved).toBe(false);
	});

	it('hold back only the part in conflict', async () => {
		const { list, server, change, elsewhere } = listOf({ a: 'one', b: 'two' });
		await list.refresh();
		change('a', 'mine');
		change('b', 'mine too');
		elsewhere('a', 'theirs');
		await list.flush();
		expect(server.parts).toEqual({ a: 'theirs', b: 'mine too' });
		expect(Object.fromEntries(list.snapshot.contested)).toEqual({ a: 'theirs' });
	});

	it('ask again when a third text arrived before the choice was saved', async () => {
		const { list, server, change, elsewhere } = listOf({ a: 'one' });
		await list.refresh();
		change('a', 'mine');
		elsewhere('a', 'second');
		await list.flush();
		elsewhere('a', 'third');
		await list.keepMine();
		expect(server.parts).toEqual({ a: 'third' });
		expect(Object.fromEntries(list.snapshot.contested)).toEqual({ a: 'third' });
		await list.keepMine();
		expect(server.parts).toEqual({ a: 'mine' });
	});

	it('not take the text of somebody else for a refused save of their own', async () => {
		const { list, server, change, elsewhere } = listOf({ a: 'one', b: 'two' });
		await list.refresh();
		change('a', 'mine');
		elsewhere('a', 'theirs');
		await list.flush();
		change('a', 'mine again');
		elsewhere('a', 'mine');
		await list.refresh();
		await list.flush();
		expect(server.parts.a).toBe('mine');
		expect(Object.fromEntries(list.snapshot.contested)).toEqual({ a: 'mine' });
	});

	it('keep an edit that was turned back while its save was under way', async () => {
		const { list, server, change } = listOf({ a: 'one' });
		await list.refresh();
		change('a', 'two');
		const saving = list.flush();
		change('a', 'one');
		await Promise.all([list.refresh(), saving]);
		await list.flush();
		expect(server.parts).toEqual({ a: 'one' });
	});

	it('accept no edit before the first load', async () => {
		const { list, change } = listOf({ a: 'one' });
		change('a', 'mine');
		expect(list.snapshot.unsaved).toBe(false);
	});

	it('go on offering a draft that matches only the own unsaved text', async () => {
		const draft = { key: 'other', version: 1, updatedAt: 1, content: { a: { now: 'same', seen: ['one'] } } };
		const { list, change, drafts } = listOf({ a: 'one' }, [draft]);
		await list.refresh();
		change('a', 'same');
		await list.refresh();
		expect(list.snapshot.recovery).toEqual([draft]);
		expect(drafts.discard).not.toHaveBeenCalled();
	});

	it('report a change of somebody else under the text being typed', async () => {
		const { list, elsewhere } = listOf({ a: 'one' });
		await list.refresh();
		list.type('a', 'mi');
		elsewhere('a', 'theirs');
		await list.refresh();
		list.type('a', 'mine');
		list.commit();
		expect(Object.fromEntries(list.snapshot.contested)).toEqual({ a: 'theirs' });
	});

	it('drop the backup of a cancelled edit', async () => {
		const { list, drafts, shown } = listOf({ a: 'one' });
		await list.refresh();
		list.type('a', 'mine');
		expect(drafts.write).toHaveBeenLastCalledWith(1, { a: { now: 'mine', seen: ['one'] } });
		drafts.clear.mockClear();
		list.cancel();
		expect(drafts.clear).toHaveBeenCalledOnce();
		expect(shown.get('a')).toBe('one');
	});

	it('leave a draft alone that touches a part changed since', async () => {
		const draft = { key: 'other', version: 1, updatedAt: 1, content: { a: { now: 'drafted', seen: ['one'] } } };
		const { list, change, drafts } = listOf({ a: 'one' }, [draft]);
		await list.refresh();
		change('a', 'newer');
		expect(list.recover(draft)).toBe(false);
		expect(drafts.discard).not.toHaveBeenCalled();
	});

	it('keep the other slot when the own backup fails', async () => {
		const draft = { key: 'other', version: 1, updatedAt: 1, content: { a: { now: 'drafted', seen: ['one'] } } };
		const { list, drafts, shown } = listOf({ a: 'one' }, [draft]);
		await list.refresh();
		drafts.write.mockImplementation(() => {
			throw new Error('quota');
		});
		list.recover(draft);
		expect(shown.get('a')).toBe('drafted');
		expect(list.snapshot.backupFailed).toBe(true);
		expect(drafts.discard).not.toHaveBeenCalled();
	});

	it.each([
		null,
		[],
		{ a: 'one' },
		{ a: { now: 1, seen: [] } },
		{ a: { now: 'one' } },
	])('refuse %j as a draft', (content) => {
		expect(isChanges(content)).toBe(false);
	});
});

/** Requests stay open until the test lets them reach the server and answers them. */
function openRequests(parts: Record<string, string>) {
	const server = { parts, version: 1 };
	const storage = sheetStorage();
	type Open = { arrive(): void; answer(): Promise<void>; fail(): Promise<void> };
	const requests: Open[] = [];
	const settled = () => new Promise<void>((resolve) => setTimeout(resolve));
	const request = <T>(serve: () => T) =>
		new Promise<T>((resolve, reject) => {
			let found: { answer: T } | undefined;
			const arrive = () => {
				found ??= { answer: serve() };
			};
			requests.push({
				arrive,
				answer() {
					arrive();
					resolve((found as { answer: T }).answer);
					return settled();
				},
				fail() {
					reject(new Error('no answer'));
					return settled();
				},
			});
		});
	const page = (writerId: string) => {
		const shown = new Map<string, string>();
		const list = createKeyedChanges({
			load: () => request(() => structuredClone(server)),
			save: (changed, version) =>
				request(() => {
					if (version !== server.version) return { status: 'conflict' as const };
					server.parts = { ...server.parts, ...(changed as Record<string, string>) };
					return { status: 'saved' as const, version: ++server.version };
				}),
			drafts: createDocumentDrafts<Changes>(() => storage, {
				namespace: 'list',
				userId: 'ada',
				fileId: 'one',
				writerId,
				accepts: isChanges,
			}),
			read: (key) => shown.get(key) ?? null,
			keys: () => shown.keys(),
			write(changed: Map<string, KeyedPart>) {
				for (const [key, part] of changed) shown.set(key, part as string);
			},
		});
		const change = (key: string, part: string) => {
			list.type(key, part);
			list.commit();
		};
		return { list, change, shown };
	};
	const next = async () => {
		await settled();
		return requests.shift() as Open;
	};
	const answerAll = async () => {
		for (let round = 0; round < 10; round++) await (await next())?.answer();
	};
	const elsewhere = (key: string, part: string) => {
		server.parts = { ...server.parts, [key]: part };
		server.version++;
	};
	return { server, storage, requests, page, next, answerAll, elsewhere };
}

describe('keyed changes while requests overlap', () => {
	async function opened(writerId = 'mine') {
		const world = openRequests({ a: 'one' });
		const page = world.page(writerId);
		void page.list.refresh();
		await world.answerAll();
		return { ...world, ...page };
	}

	it('keep an edit turned back under a read that started before its save', async () => {
		const { list, change, next, answerAll, server } = await opened();
		void list.refresh();
		const read = await next();
		read.arrive();
		change('a', 'two');
		void list.flush();
		const save = await next();
		change('a', 'one');
		await read.answer();
		await save.answer();
		void list.flush();
		await answerAll();
		expect(server.parts).toEqual({ a: 'one' });
	});

	it('keep an edit turned back when a save given up for lost lands late', async () => {
		const { list, change, next, answerAll, server } = await opened();
		change('a', 'two');
		void list.flush();
		const save = await next();
		await save.fail();
		change('a', 'one');
		void list.refresh();
		await answerAll();
		save.arrive();
		void list.flush();
		await answerAll();
		expect(server.parts).toEqual({ a: 'one' });
	});

	it('keep mine after an older save answer arrived behind a newer read', async () => {
		const { list, change, next, answerAll, server, elsewhere } = await opened();
		void list.refresh();
		const read = await next();
		change('a', 'mine');
		void list.flush();
		const save = await next();
		save.arrive();
		elsewhere('a', 'theirs');
		await read.answer();
		await save.answer();
		expect(Object.fromEntries(list.snapshot.contested)).toEqual({ a: 'theirs' });
		void list.keepMine();
		await answerAll();
		expect(server.parts).toEqual({ a: 'mine' });
	});

	it('report the old text put back by somebody else after a save answered during typing', async () => {
		const { list, change, answerAll, elsewhere } = await opened();
		change('a', 'two');
		void list.flush();
		list.type('a', 'three');
		await answerAll();
		elsewhere('a', 'one');
		void list.refresh();
		await answerAll();
		list.commit();
		expect(Object.fromEntries(list.snapshot.contested)).toEqual({ a: 'one' });
	});

	it('offer a draft turned back while its save can still land', async () => {
		const { list, change, next, answerAll, server, page } = await opened('closed');
		change('a', 'two');
		void list.flush();
		const save = await next();
		change('a', 'one');
		const reopened = page('reopened');
		void reopened.list.refresh();
		await answerAll();
		const [draft] = reopened.list.snapshot.recovery;
		expect(draft.content.a.now).toBe('one');
		save.arrive();
		reopened.list.recover(draft);
		void reopened.list.flush();
		await answerAll();
		expect(server.parts).toEqual({ a: 'one' });
	});

	it('go on reporting a refused backup after a refresh', async () => {
		const { list, change, storage, answerAll } = await opened();
		storage.setItem = () => {
			throw new Error('quota');
		};
		change('a', 'mine');
		void list.refresh();
		await answerAll();
		expect(list.snapshot).toMatchObject({ unsaved: true, backupFailed: true });
	});

	it('keep the text of a part that was left without a commit', async () => {
		const { list, shown } = await opened();
		list.type('a', 'mine');
		list.type('b', 'other');
		expect(shown.get('a')).toBe('mine');
	});

	it('stop after a refusal that a reload cannot explain', async () => {
		const { list, change, server, answerAll, requests, next } = await opened();
		change('a', 'mine');
		void list.flush();
		const save = await next();
		server.version = 2;
		save.arrive();
		server.version = 1;
		await save.answer();
		await answerAll();
		expect(requests).toEqual([]);
		expect(server.parts).toEqual({ a: 'one' });
		expect(list.snapshot.unsaved).toBe(true);
	});
});

import { describe, expect, it, vi } from 'vitest';
import type { DocumentDraft } from '#lib/state/document-drafts.ts';
import { type Changes, createKeyedChanges, isChanges, type KeyedPart } from './keyed-changes.ts';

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

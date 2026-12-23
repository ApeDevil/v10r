import { describe, expect, it } from 'vitest';
import { createSupplyLog, type SupplyLog } from '#lib/desk/supply-log.ts';
import { createSupplyLogHistory } from './supply-log-history.ts';

const PREFIX = 'afs-playground:adaptive:';

function memoryStorage(): Storage {
	const items = new Map<string, string>();
	return {
		get length() {
			return items.size;
		},
		clear: () => items.clear(),
		getItem: (key) => items.get(key) ?? null,
		key: (index) => [...items.keys()][index] ?? null,
		removeItem: (key) => {
			items.delete(key);
		},
		setItem: (key, value) => {
			items.set(key, value);
		},
	};
}

function pageLoad(session: string, events: number): SupplyLog {
	const log = createSupplyLog(session, () => 0);
	for (let i = 0; i < events; i++) {
		log.append({
			unit: { kind: 'shell', id: 'shell', parent: null },
			type: 'shown',
			evidence: 'observed',
			source: 'test',
			detail: {},
		});
	}
	return log;
}

describe('createSupplyLogHistory', () => {
	it('hands the next page load the log of this one, under the playground prefix only', () => {
		const storage = memoryStorage();
		storage.setItem('unrelated', 'kept');
		const first = createSupplyLogHistory(PREFIX, storage);
		expect(first.earlier).toEqual([]);
		first.keep(pageLoad('load-1', 3));

		expect(storage.length).toBe(2);
		expect(first.key.startsWith(PREFIX)).toBe(true);
		expect(storage.getItem('unrelated')).toBe('kept');
		const second = createSupplyLogHistory(PREFIX, storage);
		expect(second.earlier.map((e) => `${e.session}#${e.seq}`)).toEqual(['load-1#1', 'load-1#2', 'load-1#3']);
	});

	it('keeps the two loads before the current one and drops older ones whole', () => {
		const storage = memoryStorage();
		for (const session of ['load-1', 'load-2', 'load-3', 'load-4']) {
			createSupplyLogHistory(PREFIX, storage).keep(pageLoad(session, 2));
		}
		const sessions = createSupplyLogHistory(PREFIX, storage).earlier.map((e) => e.session);
		expect([...new Set(sessions)]).toEqual(['load-2', 'load-3', 'load-4']);
		expect(sessions).toHaveLength(6);
	});

	it('drops whole earlier loads before it cuts into the current one', () => {
		const storage = memoryStorage();
		createSupplyLogHistory(PREFIX, storage).keep(pageLoad('load-1', 400));
		createSupplyLogHistory(PREFIX, storage).keep(pageLoad('load-2', 400));
		const kept = createSupplyLogHistory(PREFIX, storage).earlier;
		expect(new Set(kept.map((e) => e.session))).toEqual(new Set(['load-2']));
		expect(kept).toHaveLength(400);
	});

	it('ignores stored text that is not a list of valid supply events', () => {
		const storage = memoryStorage();
		const key = createSupplyLogHistory(PREFIX, storage).key;
		storage.setItem(key, '{not json');
		expect(createSupplyLogHistory(PREFIX, storage).earlier).toEqual([]);
		storage.setItem(key, JSON.stringify([{ v: 1 }, null, 'text', { ...pageLoad('ok', 1).snapshot()[0] }]));
		expect(createSupplyLogHistory(PREFIX, storage).earlier.map((e) => e.session)).toEqual(['ok']);
	});
});

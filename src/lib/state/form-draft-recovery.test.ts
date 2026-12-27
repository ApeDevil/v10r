import { describe, expect, it } from 'vitest';
import { createFormDraftStore } from './form-draft.ts';
import { createFormDraftRecovery } from './form-draft-recovery.ts';
import { type Fields, superformsDouble } from './superforms-double.ts';

const blank: Fields = { title: '', body: '' };

type Refusal = 'none' | 'throws' | 'ignores writes';

function browserStorage(refusal: Refusal = 'none') {
	const entries = new Map<string, string>();
	return {
		refusal,
		get length() {
			return entries.size;
		},
		key: (index: number) => [...entries.keys()][index] ?? null,
		getItem: (key: string) => entries.get(key) ?? null,
		setItem(key: string, value: string) {
			if (this.refusal === 'throws') throw new DOMException('quota', 'QuotaExceededError');
			if (this.refusal === 'none') entries.set(key, value);
		},
		removeItem: (key: string) => void entries.delete(key),
		clear: () => entries.clear(),
		text: () => JSON.stringify([...entries]),
	};
}

function openPage(storage: Storage, signedIn: string | null, loaded = blank) {
	const account = { id: signedIn };
	const form = superformsDouble(loaded);
	const recovery = createFormDraftRecovery(
		form,
		() => account.id,
		(owner) => createFormDraftStore<Fields>({ formId: 'note', owner, template: loaded, storage: () => storage }),
		() => {},
	);
	recovery.open();
	return { account, form, recovery, type: (typed: Partial<Fields>) => form.form.set({ ...form.data, ...typed }) };
}

describe('a form whose account changes while it stays open', () => {
	it.each([null, 'bob'])('offers nothing of the earlier account to %s, and keeps it for its owner', (next) => {
		const storage = browserStorage();
		const page = openPage(storage, 'ada');
		page.type({ title: 'written by ada' });
		page.account.id = next;
		page.form.replace(blank);
		expect(page.recovery.offer).toBeNull();
		expect(openPage(storage, next).recovery.offer).toBeNull();
		expect(openPage(storage, 'ada').recovery.offer?.restorable).toBe(true);
	});

	it('takes back an offer that was already on the page', () => {
		const storage = browserStorage();
		openPage(storage, 'ada').type({ title: 'written by ada' });
		const page = openPage(storage, 'ada');
		expect(page.recovery.offer).not.toBeNull();
		page.account.id = 'bob';
		page.recovery.followOwner();
		expect(page.recovery.offer).toBeNull();
		page.recovery.restore(true);
		expect(page.form.data).toEqual(blank);
	});

	it('stores what is typed after a sign-in for that account, not for everyone signed out', () => {
		const storage = browserStorage();
		const page = openPage(storage, null);
		page.account.id = 'ada';
		page.recovery.followOwner();
		page.type({ title: 'written by ada' });
		expect(openPage(storage, null).recovery.offer).toBeNull();
		expect(openPage(storage, 'ada').recovery.offer?.restorable).toBe(true);
	});

	it('leaves text of the earlier account that is still on the form out of the next one’s draft', () => {
		const storage = browserStorage();
		const page = openPage(storage, 'ada');
		page.type({ title: 'written by ada' });
		storage.clear();
		page.account.id = 'bob';
		page.recovery.followOwner();
		page.type({ body: 'written by bob' });
		expect(storage.text()).toContain('written by bob');
		expect(storage.text()).not.toContain('written by ada');
	});

	it('does not put text typed during the earlier account’s submit back on the form', () => {
		const page = openPage(browserStorage(), 'ada');
		page.type({ title: 'sent' });
		page.recovery.submission.onSubmit({} as never);
		page.type({ body: 'typed by ada meanwhile' });
		page.account.id = 'bob';
		page.form.replace(blank);
		page.recovery.submission.onUpdated({} as never);
		expect(page.form.data).toEqual(blank);
	});

	it('keeps offering to the same account when its data is refreshed', () => {
		const page = openPage(browserStorage(), 'ada');
		page.type({ title: 'typed' });
		page.form.replace(blank);
		expect(page.recovery.offer?.restorable).toBe(true);
		expect(page.recovery.saveFailed).toBe(false);
	});
});

describe('a form whose browser does not hold the draft', () => {
	it.each<Refusal>(['throws', 'ignores writes'])('says so when storage %s', (refusal) => {
		const page = openPage(browserStorage(refusal), 'ada');
		expect(page.recovery.saveFailed).toBe(false);
		page.type({ title: 'typed' });
		expect(page.recovery.saveFailed).toBe(true);
	});

	it('stops claiming a kept draft once storage was erased, until the next change stores it again', () => {
		const storage = browserStorage();
		const page = openPage(storage, 'ada');
		page.type({ title: 'typed' });
		expect(page.recovery.saveFailed).toBe(false);
		storage.clear();
		expect(page.recovery.saveFailed).toBe(true);
		page.type({ body: 'more' });
		expect(page.recovery.saveFailed).toBe(false);
	});

	it.each<Refusal>([
		'throws',
		'ignores writes',
	])('offers typed text that a refresh replaced, warns until it is back or waved off, when storage %s', (refusal) => {
		const page = openPage(browserStorage(refusal), 'ada');
		page.type({ title: 'typed' });
		page.form.replace({ title: '', body: 'saved elsewhere' });
		expect(page.recovery.offer?.restorable).toBe(true);
		expect(page.recovery.saveFailed).toBe(true);
		page.recovery.restore();
		expect(page.form.data).toEqual({ title: 'typed', body: 'saved elsewhere' });
		expect(page.recovery.offer).toBeNull();
		expect(page.recovery.saveFailed).toBe(true);
		page.form.replace(blank);
		page.recovery.discard();
		expect(page.recovery.offer).toBeNull();
		expect(page.recovery.saveFailed).toBe(false);
	});

	it('asks before replacing a value that was saved meanwhile, also for text it holds only in memory', () => {
		const page = openPage(browserStorage('throws'), 'ada');
		page.type({ title: 'typed' });
		page.form.replace({ title: 'saved elsewhere', body: '' });
		expect(page.recovery.offer).toMatchObject({
			restorable: false,
			contested: [{ field: 'title', drafted: 'typed' }],
		});
		page.recovery.restore();
		expect(page.form.data.title).toBe('saved elsewhere');
		page.recovery.restore(true);
		expect(page.form.data.title).toBe('typed');
	});

	it('forgets text held in memory when the refreshed data already has it, and when the account changes', () => {
		const page = openPage(browserStorage('throws'), 'ada');
		page.type({ title: 'typed' });
		page.form.replace({ title: 'typed', body: '' });
		expect([page.recovery.offer, page.recovery.saveFailed]).toEqual([null, false]);
		page.type({ body: 'more' });
		page.account.id = 'bob';
		page.form.replace(blank);
		expect([page.recovery.offer, page.recovery.saveFailed]).toEqual([null, false]);
	});

	it('is quiet again after an accepted submit', () => {
		const page = openPage(browserStorage('throws'), 'ada');
		page.type({ title: 'typed' });
		page.recovery.submission.onSubmit({} as never);
		page.recovery.submission.onUpdate({ form: { valid: true }, result: { type: 'success' } } as never);
		page.form.replace(blank);
		page.recovery.submission.onUpdated({} as never);
		expect([page.recovery.offer, page.recovery.saveFailed]).toEqual([null, false]);
	});

	it('never holds a credential in memory either', () => {
		const loaded = { title: '', password: '' };
		const store = createFormDraftStore({ formId: 'login', owner: null, template: loaded, storage: () => null });
		store.write({ title: 'typed', password: 'hunter2' }, loaded);
		store.handOver();
		expect(store.list()).toMatchObject([{ data: { title: 'typed' }, inMemory: true }]);
		expect(JSON.stringify(store.list())).not.toContain('hunter2');
	});
});

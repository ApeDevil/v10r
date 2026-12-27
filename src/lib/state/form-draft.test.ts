import { describe, expect, it } from 'vitest';
import { compareDraft, createFormDraftStore, isSensitiveField } from './form-draft';

/** A Storage double; `full` makes every write throw like a quota error. */
function memoryStorage(full = false): Storage {
	const map = new Map<string, string>();
	return {
		get length() {
			return map.size;
		},
		clear: () => map.clear(),
		getItem: (k) => map.get(k) ?? null,
		key: (i) => [...map.keys()][i] ?? null,
		removeItem: (k) => void map.delete(k),
		setItem: (k, v) => {
			if (full) throw new DOMException('quota', 'QuotaExceededError');
			map.set(k, v);
		},
	};
}

const template = { subject: '', message: '', password: '', apiToken: '', count: 0, agree: false, tags: [] as string[] };
type Form = typeof template;

function store(storage: Storage, overrides: Partial<Parameters<typeof createFormDraftStore<Form>>[0]> = {}) {
	return createFormDraftStore<Form>({
		formId: 'contact',
		owner: 'usr_1',
		template,
		storage: () => storage,
		...overrides,
	});
}

/** What the next page load finds: the newest draft an earlier one left. */
const found = (storage: Storage, overrides: Parameters<typeof store>[1] = {}) => store(storage, overrides).list()[0];
const onlySlot = (storage: Storage) => storage.getItem(storage.key(0) as string) ?? '';

describe('form drafts', () => {
	it('round-trips what the person typed, with the values it replaced', () => {
		const storage = memoryStorage();
		const typed = { subject: 'Hi', message: 'Long text', count: 3, agree: true, tags: ['a'] };
		expect(store(storage).write({ ...template, ...typed })).toBe(true);
		expect(found(storage)).toMatchObject({
			data: typed,
			base: { subject: '', message: '', count: 0, agree: false, tags: [] },
			savedAt: expect.any(Number),
		});
	});

	it('never stores credential-like fields or excluded ones', () => {
		const storage = memoryStorage();
		const withSecrets = { ...template, password: 'loaded secret' };
		store(storage, { exclude: ['message'], template: withSecrets }).write({
			...template,
			subject: 'Hi',
			message: 'skip me',
			password: 'hunter2',
			apiToken: 'tok_123',
		});
		const raw = onlySlot(storage);
		for (const secret of ['hunter2', 'tok_123', 'skip me', 'loaded secret']) expect(raw).not.toContain(secret);
		expect(found(storage).data).toEqual({ subject: 'Hi' });
	});

	it('never writes a field outside the form', () => {
		const storage = memoryStorage();
		store(storage).write({ ...template, subject: 'Hi', invoiceNote: 'not a form field' } as Form);
		expect(onlySlot(storage)).not.toContain('invoiceNote');
		expect(found(storage).data).toEqual({ subject: 'Hi' });
	});

	it('tells the fields that can go back from those that got a newer value', () => {
		const storage = memoryStorage();
		const loaded = { ...template, subject: 'Report', message: 'v1' };
		store(storage, { template: loaded }).write({ ...loaded, subject: 'Report, edited', message: 'v1, edited' });

		const reloaded = { ...loaded, message: 'v2 from another device' };
		expect(compareDraft(found(storage, { template: reloaded }), reloaded)).toEqual({
			restorable: { subject: 'Report, edited' },
			contested: { message: 'v1, edited' },
		});
	});

	it('finds nothing to restore or decide where the form already shows the drafted value', () => {
		const draft = { data: { tags: ['x'] }, base: { tags: [] } };
		expect(compareDraft(draft, { ...template, tags: ['x'] })).toEqual({ restorable: {}, contested: {} });
	});

	it('keeps a field the person emptied', () => {
		const loaded = { ...template, subject: 'Report' };
		const storage = memoryStorage();
		store(storage, { template: loaded }).write({ ...loaded, subject: '' });
		expect(found(storage, { template: loaded }).data).toEqual({ subject: '' });
	});

	it('gives every page load a slot of its own, so a second tab never erases the first', () => {
		const storage = memoryStorage();
		const [first, second] = [store(storage), store(storage)];
		first.write({ ...template, message: 'ten minutes of work' });
		second.write({ ...template, message: 'z' });
		second.clear();
		expect(second.list().map(({ data }) => data)).toEqual([{ message: 'ten minutes of work' }]);
	});

	it('keeps no slot once every change is undone', () => {
		const storage = memoryStorage();
		const s = store(storage);
		s.write({ ...template, subject: 'x' });
		s.write(template);
		expect(storage.length).toBe(0);
	});

	it('reports a change it cannot carry, but not one it leaves out on purpose', () => {
		const nested = { title: '', lines: [] as { sku: string }[], due: null as string | null, password: '', note: '' };
		const storage = memoryStorage();
		const s = createFormDraftStore({
			formId: 'order',
			owner: null,
			template: nested,
			exclude: ['note'],
			storage: () => storage,
		});
		expect(s.write({ ...nested, title: 'x' })).toBe(true);
		expect(s.write({ ...nested, password: 'hunter2', note: 'left out' })).toBe(true);
		expect(s.write({ ...nested, title: 'x', lines: [{ sku: 'A1' }] })).toBe(false);
		expect(s.write({ ...nested, title: 'x', due: '2026-12-24' })).toBe(false);
	});

	it('recognises credential fields by word, in camelCase, snake_case and kebab-case', () => {
		const secret = [
			'password',
			'newPassword',
			'newpassword',
			'pinCode',
			'pin_code',
			'apiKey',
			'api_key',
			'privateKey',
			'pwd',
			'newPwd',
			'mfaCode',
			'verificationCode',
			'recoveryCode',
			'credential',
			'authKey',
			'accountNumber',
			'card-number',
			'cvv',
			'iban',
			'otp',
			'clientSecret',
			'accessToken',
		];
		const plain = ['subject', 'message', 'name', 'email', 'bio', 'keyword', 'author', 'spinner', 'tags'];
		expect(secret.filter((n) => !isSensitiveField(n))).toEqual([]);
		expect(plain.filter((n) => isSensitiveField(n))).toEqual([]);
	});

	it('shows no draft to another account, to a signed-out visitor or on another record', () => {
		const storage = memoryStorage();
		store(storage, { formId: 'product:1' }).write({ ...template, subject: 'mine' });
		expect(store(storage, { formId: 'product:1' }).list()).toHaveLength(1);
		for (const other of [{ owner: 'usr_2' }, { owner: null }, { formId: 'product:12' }, { formId: 'product' }]) {
			expect(store(storage, { formId: 'product:1', ...other }).list()).toEqual([]);
		}
	});

	it('drops a draft of another form version, unknown fields and values of the wrong type', () => {
		const storage = memoryStorage();
		const key = 'v10r:form-draft:usr_1:contact:earlier';
		const put = (content: unknown) => storage.setItem(key, JSON.stringify({ version: 1, updatedAt: 5, content }));
		put({ data: { subject: 42, message: 'ok', evil: '<x>' }, base: { message: 1 } });
		expect(store(storage).list()).toEqual([{ key, savedAt: 5, data: { message: 'ok' }, base: {} }]);
		expect(store(storage, { version: 2 }).list()).toEqual([]);
		for (const content of [
			{ data: { password: 'x' }, base: {} },
			{ data: null, base: {} },
			{ data: {} },
			'text',
			null,
		]) {
			put(content);
			expect(store(storage).list()).toEqual([]);
		}
		storage.setItem(key, '{not json');
		expect(store(storage).list()).toEqual([]);
	});

	it('reports a refused write and survives storage that is missing or throws', () => {
		const typed = { ...template, subject: 'x' };
		expect(store(memoryStorage(true)).write(typed)).toBe(false);
		const missing = store(memoryStorage(), { storage: () => null });
		expect(missing.write(typed)).toBe(false);
		expect(missing.list()).toEqual([]);
		const throwing = store(memoryStorage(), {
			storage: () => {
				throw new Error('SecurityError');
			},
		});
		expect(throwing.list()).toEqual([]);
		expect(() => throwing.clear()).not.toThrow();
	});
});

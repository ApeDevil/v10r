import { describe, expect, it } from 'vitest';
import { createDocumentAutosave, type DocumentSave, type DocumentSnapshot } from './document-autosave.ts';
import { createDocumentDrafts } from './document-drafts.ts';
import { createFormDraftStore, type FormDraftStore } from './form-draft.ts';
import { createFormDraftRecovery } from './form-draft-recovery.ts';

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

const microtasks = async () => {
	for (let i = 0; i < 12; i++) await Promise.resolve();
};

/** Every order of up to `steps` actions, each run in a world of its own. */
async function everyOrder(
	steps: number,
	create: () => { enabled(): string[]; run(action: string): Promise<void> | void; check(): Promise<void> | void },
): Promise<number> {
	let orders = 0;
	const open: string[][] = [[]];
	for (let taken = open.pop(); taken; taken = open.pop()) {
		const world = create();
		try {
			for (const action of taken) {
				await world.run(action);
				await microtasks();
			}
			if (taken.length < steps) for (const action of world.enabled()) open.push([...taken, action]);
			await world.check();
		} catch (cause) {
			throw new Error(`Order: ${taken.join(' → ')}`, { cause });
		}
		orders++;
	}
	return orders;
}

type Fields = Record<'title' | 'body', string>;

/** What Superforms does to a form's data and its tainted state, as read in `superForm.js`. */
function superformsDouble(loaded: Fields) {
	let data = { ...loaded };
	let clean = { ...loaded };
	let tainted: Record<string, true | undefined> | undefined;
	const followers = new Set<(data: Fields) => void>();
	const tell = () => {
		for (const follow of followers) follow(data);
	};
	return {
		form: {
			subscribe(follow: (data: Fields) => void) {
				follow(data);
				followers.add(follow);
				return () => void followers.delete(follow);
			},
			set(next: Fields) {
				tainted ??= {};
				for (const name of ['title', 'body'] as const) {
					if (next[name] !== data[name]) tainted[name] = next[name] === clean[name] ? undefined : true;
				}
				data = { ...next };
				tell();
			},
		},
		tainted: {
			subscribe(follow: (value: unknown) => void) {
				follow(tainted);
				return () => {};
			},
		},
		get data() {
			return data;
		},
		replace(next: Fields) {
			tainted = undefined;
			clean = { ...next };
			data = { ...next };
			tell();
		},
	};
}

type SubmitAnswer = Parameters<ReturnType<typeof createFormDraftRecovery>['submission']['onUpdate']>[0];

function formWorld(changeStore: (store: FormDraftStore<Fields>) => Partial<FormDraftStore<Fields>> = () => ({})) {
	const storage = memoryStorage();
	const server: Fields = { title: '', body: '' };
	let written = 0;
	/** Typed values the person has neither typed over nor sent successfully. */
	const owed = new Set<string>();
	const openPage = ({ owner = 'ada', formId = 'note' } = {}) => {
		const form = superformsDouble(server);
		const store = createFormDraftStore<Fields>({ formId, owner, template: { ...server }, storage: () => storage });
		const recovery = createFormDraftRecovery(form, { ...store, ...changeStore(store) }, () => {});
		return { form, recovery, close: recovery.open(), sent: null as Fields | null };
	};
	let page = openPage();

	const reopen = () => {
		page.close();
		page = openPage();
	};
	const type = (name: keyof Fields) => {
		const value = `typed ${++written}`;
		owed.delete(page.form.data[name]);
		owed.add(value);
		page.form.form.set({ ...page.form.data, [name]: value });
	};
	const answer = (accepted: boolean) => {
		const sent = page.sent as Fields;
		page.sent = null;
		const event = { form: { valid: accepted }, result: { type: accepted ? 'success' : 'failure' } };
		page.recovery.submission.onUpdate(event as unknown as SubmitAnswer);
		if (accepted) {
			Object.assign(server, sent);
			for (const value of Object.values(sent)) owed.delete(value);
		}
		page.form.replace(sent);
		page.recovery.submission.onUpdated({} as never);
	};
	const restore = () => {
		const shown = { ...page.form.data };
		const contested = page.recovery.offer?.contested ?? [];
		page.recovery.restore();
		for (const { field } of contested) {
			expect(page.form.data[field as keyof Fields], 'a newer value').toBe(shown[field as keyof Fields]);
		}
	};
	const drafted = () =>
		Array.from({ length: storage.length }, (_, i) => storage.getItem(storage.key(i) as string) as string);

	return {
		enabled: () => [
			'types the title',
			'types the body',
			'reloads',
			'gets its data refreshed',
			'opens after a newer save elsewhere',
			...(page.sent ? ['is accepted', 'is refused'] : ['sends']),
			...(page.recovery.offer ? ['restores'] : []),
		],
		run(action: string) {
			if (action === 'types the title') type('title');
			else if (action === 'types the body') type('body');
			else if (action === 'reloads') reopen();
			else if (action === 'gets its data refreshed') page.form.replace(server);
			else if (action === 'opens after a newer save elsewhere') {
				server.body = `saved elsewhere ${++written}`;
				reopen();
			} else if (action === 'sends') {
				page.sent = { ...page.form.data };
				page.recovery.submission.onSubmit({} as never);
			} else if (action === 'restores') restore();
			else answer(action === 'is accepted');
		},
		check() {
			const kept = JSON.stringify([page.form.data, drafted()]);
			for (const value of owed) expect(kept, 'text still owed to the person').toContain(value);
			for (const elsewhere of [{ owner: 'bob' }, { formId: 'other note' }]) {
				const stranger = openPage(elsewhere);
				expect(stranger.recovery.offer, `a draft shown to ${JSON.stringify(elsewhere)}`).toBeNull();
				stranger.close();
			}

			reopen();
			const drafts = page.recovery.offer ? drafted().length : 0;
			let answers = 0;
			for (; page.recovery.offer; answers++) {
				expect(answers, 'answers needed').toBeLessThan(2 * drafts);
				for (const { drafted: value } of page.recovery.offer.contested) expect(String(value)).toMatch(/^typed/);
				if (page.recovery.offer.restorable) restore();
				else page.recovery.discard();
			}
		},
	};
}

describe('a form interrupted at any point', () => {
	it('keeps every typed value, shows each newer one and offers nothing to another account or form', async () => {
		expect(await everyOrder(5, formWorld)).toBe(12215);
	});

	it.each<{ name: string; change: Parameters<typeof formWorld>[0] }>([
		{ name: 'refreshed data takes over the draft slot', change: () => ({ handOver() {} }) },
		{ name: 'waiting drafts are never listed', change: () => ({ list: () => [], write: () => true }) },
	])('loses text when $name', async ({ change }) => {
		await expect(everyOrder(3, () => formWorld(change))).rejects.toMatchObject({
			cause: { message: expect.stringContaining('text still owed to the person') },
		});
	});
});

type Sheet = Record<'ada' | 'bob', number>;
const isSheet = (content: unknown): content is Sheet => typeof (content as Sheet | null)?.ada === 'number';

function documentWorld() {
	const storage = memoryStorage();
	const server: DocumentSnapshot<Sheet> = { content: { ada: 0, bob: 0 }, version: 0 };
	let typed = 0;
	let bobSaved = 0;
	let pages = 0;
	/** Typing past an offered draft whose own save may still land: a second line of work. */
	let twoLines = false;
	let wire: { arrive(): void; answer(): void } | null = null;
	const openPage = () => {
		wire = null;
		const autosave = createDocumentAutosave<Sheet>({
			load: async () => ({ content: { ...server.content }, version: server.version }),
			save: ({ content, version }) =>
				new Promise((resolve) => {
					let result: DocumentSave | undefined;
					const arrive = () => {
						if (result) return;
						if (version !== server.version) result = { status: 'conflict' };
						else {
							server.content = { bob: content.bob, ada: content.ada };
							result = { status: 'saved', version: ++server.version };
						}
					};
					wire = {
						arrive,
						answer() {
							arrive();
							wire = null;
							resolve(result as DocumentSave);
						},
					};
				}),
			drafts: createDocumentDrafts(() => storage, {
				namespace: 'sheet',
				userId: 'ada',
				fileId: 'budget',
				writerId: `page ${++pages}`,
				accepts: isSheet,
			}),
			apply: () => {},
			delayMs: 1_000_000,
		});
		return { autosave, ready: autosave.refresh() };
	};
	let page = openPage();
	const settle = async () => {
		for (let i = 0; i < 4; i++) {
			void page.autosave.flush();
			await microtasks();
			(wire as { answer(): void } | null)?.answer();
			await microtasks();
		}
	};

	return {
		enabled: () => {
			const { loaded, unsaved, saving, recovery, conflict } = page.autosave.snapshot;
			return [
				...(loaded ? ['types'] : []),
				...(unsaved && !saving && !conflict ? ['saves'] : []),
				...(wire ? ['is answered', 'closes after the save landed', 'closes and the save lands late'] : []),
				'closes',
				'bob saves',
				...(recovery.length > 0 && !unsaved && !saving ? ['recovers'] : []),
			];
		},
		async run(action: string) {
			await page.ready;
			const request = wire;
			if (action === 'types') {
				twoLines ||= page.autosave.snapshot.recovery.length > 0;
				page.autosave.change({ ...(page.autosave.draft.content as Sheet), ada: ++typed });
			} else if (action === 'saves') void page.autosave.flush();
			else if (action === 'is answered') request?.answer();
			else if (action === 'bob saves') {
				server.content = { ...server.content, bob: ++bobSaved };
				server.version++;
			} else if (action === 'recovers') {
				page.autosave.recover(page.autosave.snapshot.recovery[0]);
			} else {
				if (action === 'closes after the save landed') request?.arrive();
				page = openPage();
				await page.ready;
				if (action === 'closes and the save lands late') request?.arrive();
			}
		},
		async check() {
			await page.ready;
			const kept = () => {
				const slots = Array.from({ length: storage.length }, (_, i) =>
					JSON.parse(storage.getItem(storage.key(i) as string) as string),
				);
				return [server.content.ada, ...slots.map((slot) => slot.content.ada)];
			};
			expect(Math.max(...kept()), 'the last edit').toBe(typed);
			expect(server.content.bob, "bob's save").toBe(bobSaved);

			await settle();
			page = openPage();
			await page.ready;
			for (const draft of page.autosave.snapshot.recovery) expect(draft.content).not.toEqual(server.content);
			const [newest] = [...page.autosave.snapshot.recovery].sort((a, b) => b.content.ada - a.content.ada);
			if (newest) {
				page.autosave.recover(newest);
				await settle();
				const { conflict, unsaved } = page.autosave.snapshot;
				if (bobSaved === 0 && !twoLines) expect(conflict, 'in conflict with nobody').toBe(false);
				expect(conflict || !unsaved).toBe(true);
			}
			expect(Math.max(...kept()), 'the last edit').toBe(typed);
			expect(server.content.bob, "bob's save").toBe(bobSaved);
		},
	};
}

describe('a document interrupted at any point', () => {
	it('keeps the last edit, never replaces a newer save and reports no conflict with itself', async () => {
		expect(await everyOrder(6, documentWorld)).toBe(1684);
	});
});

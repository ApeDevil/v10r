import { createDocumentAutosave } from '#lib/state/document-autosave.ts';
import { createDocumentDrafts } from '#lib/state/document-drafts.ts';

const noDrafts = { write() {}, clear() {}, discard() {}, list: () => [] };
const after = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function savesAfterFailedReload() {
	let online = true;
	let saves = 0;
	const session = createDocumentAutosave<string>({
		async load() {
			if (!online) throw new Error('offline');
			return { content: 'one', version: 1 };
		},
		async save() {
			saves++;
			return { status: 'saved', version: 2 };
		},
		drafts: noDrafts,
		apply() {},
		delayMs: 20,
	});
	await session.refresh();
	session.change('two');
	online = false;
	await session.discardAndReload();
	online = true;
	await after(200);
	return { saves, unsaved: session.snapshot.unsaved };
}

async function conflictWithOwnSave() {
	const server = { content: 'one', version: 1 };
	let calls = 0;
	const session = createDocumentAutosave<string>({
		load: async () => ({ ...server }),
		async save({ content, version }) {
			calls++;
			if (calls === 1 || calls === 3) throw new Error('never arrived');
			if (version !== server.version) return { status: 'conflict' };
			server.content = content;
			server.version++;
			if (calls === 2) throw new Error('arrived, answer lost');
			return { status: 'saved', version: server.version };
		},
		drafts: noDrafts,
		apply() {},
		delayMs: 60_000,
	});
	await session.refresh();
	for (const text of ['two', 'three', 'four', 'five']) {
		session.change(text);
		await session.flush();
	}
	return { stored: server.content, conflict: session.snapshot.conflict };
}

function newerDraftDiscarded() {
	const items = new Map<string, string>();
	const storage = {
		get length() {
			return items.size;
		},
		key: (index: number) => [...items.keys()][index] ?? null,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
		removeItem: (key: string) => void items.delete(key),
		clear: () => items.clear(),
	};
	const tab = (writerId: string) =>
		createDocumentDrafts<string>(() => storage, {
			namespace: 'note',
			userId: 'ann',
			fileId: 'file',
			writerId,
			accepts: (content): content is string => typeof content === 'string',
		});
	const [first, second] = [tab('first'), tab('second')];
	first.write(1, 'old');
	const [offered] = second.list();
	first.write(1, 'typed since');
	second.discard(offered.key);
	return { offered: offered.content, left: second.list().map(({ content }) => content) };
}

console.log(
	JSON.stringify(
		{
			'a failed reload cancels the waiting save': await savesAfterFailedReload(),
			'a save between two lost ones is taken for a conflict': await conflictWithOwnSave(),
			'dismissing a draft removes what its tab wrote since': newerDraftDiscarded(),
		},
		null,
		'\t',
	),
);

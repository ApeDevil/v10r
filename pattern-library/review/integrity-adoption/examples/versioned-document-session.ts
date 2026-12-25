import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

export interface StoredNote {
	text: string;
	version: number;
}
export type SaveAnswer = { status: 'saved'; version: number } | { status: 'conflict' };
export type SessionStatus = 'loading' | 'saved' | 'unsaved' | 'saving' | 'conflict' | 'failed';
export interface SessionOptions {
	load(): Promise<StoredNote>;
	save(snapshot: StoredNote): Promise<SaveAnswer>;
	storage: { length: number; key(index: number): string | null } & Record<'getItem', (key: string) => string | null> & {
			setItem(key: string, value: string): void;
			removeItem(key: string): void;
		};
	user: string;
	document: string;
	delayMs: number;
}

export async function openServer() {
	const db = await PGlite.create();
	await db.exec('create table note (id text primary key, text text not null, version integer not null default 1)');
	return {
		async create(text: string) {
			const id = randomUUID();
			await db.query('insert into note (id, text) values ($1, $2)', [id, text]);
			return { id, version: 1 };
		},
		async load(id: string): Promise<StoredNote> {
			const { rows } = await db.query<StoredNote>('select text, version from note where id = $1', [id]);
			if (!rows[0]) throw new Error('No such note');
			return rows[0];
		},
		async save(id: string, { text, version }: StoredNote): Promise<SaveAnswer> {
			const { rows } = await db.query<{ version: number }>(
				'update note set text = $2, version = version + 1 where id = $1 and version = $3 returning version',
				[id, text, version],
			);
			return rows[0] ? { status: 'saved', version: rows[0].version } : { status: 'conflict' };
		},
		close: () => db.close(),
	};
}

export function openSession({ load, save, storage, user, document, delayMs }: SessionOptions) {
	const prefix = `note-draft:${encodeURIComponent(user)}:${encodeURIComponent(document)}:`;
	const slot = `${prefix}${randomUUID()}`;
	let confirmed: StoredNote | null = null;
	let shown = '';
	let pending: string | null = null;
	let unanswered: string[] = [];
	let conflicted = false;
	let failed = false;
	let theirs: StoredNote | null = null;
	let adopted: string | null = null;
	let running: Promise<void> | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const read = (key: string): StoredNote | null => {
		try {
			const draft = JSON.parse(storage.getItem(key) ?? 'null');
			return draft && typeof draft.text === 'string' && Number.isInteger(draft.version) ? draft : null;
		} catch {
			return null;
		}
	};
	const backUp = () => {
		if (pending === null) storage.removeItem(slot);
		else storage.setItem(slot, JSON.stringify({ text: pending, version: confirmed?.version ?? 0 }));
		if (adopted) storage.removeItem(adopted);
		adopted = null;
	};
	const confirm = (snapshot: StoredNote) => {
		confirmed = snapshot;
		unanswered = [];
		conflicted = failed = false;
		theirs = null;
	};
	const show = (snapshot: StoredNote) => {
		confirm(snapshot);
		shown = snapshot.text;
		pending = null;
		backUp();
	};
	const settle = (sent: string, version: number) => {
		confirm({ text: sent, version });
		if (pending === sent) pending = null;
		backUp();
	};

	async function send() {
		while (confirmed && pending !== null && !conflicted) {
			const sent = pending;
			try {
				const answer = await save({ text: sent, version: confirmed.version });
				if (answer.status === 'saved') {
					settle(sent, answer.version);
					continue;
				}
				const stored = unanswered.length > 0 ? await load() : null;
				if (stored && unanswered.includes(stored.text)) settle(stored.text, stored.version);
				else conflicted = true;
			} catch {
				unanswered.push(sent);
				failed = true;
				return;
			}
		}
	}
	function flush(): Promise<void> {
		clearTimeout(timer);
		running ??= send().finally(() => {
			running = null;
		});
		return running;
	}
	function edit(text: string) {
		if (!confirmed) throw new Error('The note is not loaded');
		shown = pending = text;
		backUp();
		clearTimeout(timer);
		if (!conflicted) timer = setTimeout(() => void flush(), delayMs);
	}
	const ready = load().then(show, () => {
		failed = true;
	});

	return {
		ready,
		state(): { status: SessionStatus; text: string } {
			const status = conflicted
				? 'conflict'
				: running
					? 'saving'
					: failed
						? 'failed'
						: !confirmed
							? 'loading'
							: pending !== null
								? 'unsaved'
								: 'saved';
			return { status, text: shown };
		},
		edit,
		flush,
		async reload() {
			clearTimeout(timer);
			await running;
			const before = shown;
			try {
				const stored = await load();
				if (shown === before) show(stored);
			} catch {
				failed = true;
			}
		},
		async conflict() {
			if (!conflicted) return null;
			theirs = await load();
			return { mine: shown, theirs: theirs.text };
		},
		async resolve(choice: 'mine' | 'theirs') {
			if (!conflicted) return;
			if (!theirs) throw new Error('Show both texts first');
			if (choice === 'theirs') return show(theirs);
			const mine = shown;
			confirm(theirs);
			pending = mine;
			backUp();
			await flush();
		},
		drafts() {
			const found: { key: string; text: string }[] = [];
			for (let index = 0; index < storage.length; index++) {
				const key = storage.key(index);
				if (!key?.startsWith(prefix) || key === slot) continue;
				const draft = read(key);
				if (draft) found.push({ key, text: draft.text });
			}
			return found;
		},
		adopt(key: string) {
			const draft = key.startsWith(prefix) && key !== slot ? read(key) : null;
			if (!draft || !confirmed) return;
			if (pending !== null) throw new Error('Save or give up the own changes first');
			adopted = key;
			conflicted = draft.version !== confirmed.version;
			edit(draft.text);
		},
		dismiss(key: string) {
			if (key.startsWith(prefix) && key !== slot) storage.removeItem(key);
		},
		async close() {
			await flush();
		},
	};
}

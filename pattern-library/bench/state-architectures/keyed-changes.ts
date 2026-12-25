import type { DocumentDraft, DocumentDrafts } from '#lib/state/document-drafts.ts';

/** A part of a document, or `null` where the document has no such part. */
export type KeyedPart = string | null;

/** `seen` lists what the server may hold there without anybody else having written: the text edited from, and those sent. */
export interface Change {
	now: KeyedPart;
	seen: KeyedPart[];
}
export type Changes = Record<string, Change>;

export interface KeyedChangesPorts {
	load(): Promise<{ parts: Record<string, string>; version: number }>;
	save(
		changed: Record<string, KeyedPart>,
		version: number,
	): Promise<{ status: 'saved'; version: number } | { status: 'conflict' }>;
	drafts: DocumentDrafts<Changes>;
	read(key: string): KeyedPart;
	keys(): Iterable<string>;
	write(parts: Map<string, KeyedPart>): void;
}

export function isChanges(content: unknown): content is Changes {
	const part = (value: unknown) => value === null || typeof value === 'string';
	return (
		!!content &&
		typeof content === 'object' &&
		!Array.isArray(content) &&
		Object.values(content).every((change) => part(change?.now) && Array.isArray(change.seen) && change.seen.every(part))
	);
}

/** Whether the server holds this text and no save still under way can put another there. */
const isSettled = ({ now, seen }: Change, stored: KeyedPart) =>
	now === stored && seen.slice(1).every((sent) => sent === stored);

/** One document edited as a set of changed parts: only those are backed up, sent and compared with other writers. */
export function createKeyedChanges({ load, save, drafts, read, keys, write }: KeyedChangesPorts) {
	const changes = new Map<string, Change>();
	/** What another writer stored in a part this person changed too. */
	const contested = new Map<string, KeyedPart>();
	let typing: (Change & { key: string }) | null = null;
	let version = -1;
	let backupFailed = false;
	let recovery: DocumentDraft<Changes>[] = [];
	let sending: Promise<void> | null = null;

	function backUp() {
		const unsaved = Object.fromEntries(changes);
		if (typing) unsaved[typing.key] = { now: typing.now, seen: typing.seen };
		try {
			if (Object.keys(unsaved).length > 0) drafts.write(version, unsaved);
			else drafts.clear();
			backupFailed = false;
		} catch {
			backupFailed = true;
		}
	}

	function put(key: string, change: Change) {
		const stored = changes.has(key) ? undefined : read(key);
		changes.set(key, change);
		if (stored !== undefined && stored !== change.now && !change.seen.includes(stored)) contested.set(key, stored);
	}

	function join(remote: { parts: Record<string, string>; version: number }) {
		if (remote.version < version) return;
		version = remote.version;
		const shown = new Map<string, KeyedPart>();
		for (const key of new Set([...keys(), ...Object.keys(remote.parts), ...changes.keys()])) {
			const stored = remote.parts[key] ?? null;
			const change = changes.get(key);
			if (!change || isSettled(change, stored)) {
				changes.delete(key);
				contested.delete(key);
				if (read(key) !== stored) shown.set(key, stored);
			} else if (!change.seen.includes(stored)) contested.set(key, stored);
			else contested.delete(key);
		}
		if (shown.size > 0) write(shown);
		backUp();
	}

	async function refresh() {
		await sending;
		join(await load());
		try {
			recovery = drafts.list().filter((draft) => {
				if (Object.entries(draft.content).some(([key, change]) => changes.has(key) || !isSettled(change, read(key))))
					return true;
				drafts.discard(draft.key);
				return false;
			});
		} catch {
			backupFailed = true;
		}
	}

	async function send() {
		for (;;) {
			const sent = [...changes].filter(([key]) => !contested.has(key)).map(([key, { now }]) => [key, now] as const);
			if (sent.length === 0) return;
			for (const [key, now] of sent) changes.get(key)?.seen.push(now);
			const basedOn = version;
			const answer = await save(Object.fromEntries(sent), basedOn);
			if (answer.status === 'conflict') {
				for (const [key, now] of sent) {
					const seen = changes.get(key)?.seen;
					if (seen?.includes(now)) seen.splice(seen.lastIndexOf(now), 1);
				}
				join(await load());
				if (version === basedOn) return;
				continue;
			}
			// A newer state that a refresh brought meanwhile has already been compared with these changes.
			if (answer.version < version) continue;
			version = answer.version;
			for (const [key, now] of sent) {
				const change = changes.get(key);
				if (change?.now === now) changes.delete(key);
				else if (change) change.seen = [now];
				if (typing?.key === key) typing.seen = [now];
			}
			backUp();
		}
	}

	function flush(): Promise<void> {
		sending ??= send()
			.catch(() => {})
			.finally(() => {
				sending = null;
			});
		return sending;
	}

	function commit() {
		if (!typing) return;
		const { key, now, seen } = typing;
		typing = null;
		if (now !== read(key)) {
			put(key, { now, seen });
			write(new Map([[key, now]]));
		}
		backUp();
	}

	return {
		refresh,
		flush,
		type(key: string, now: KeyedPart) {
			if (version < 0) return;
			if (typing && typing.key !== key) commit();
			typing = { key, now, seen: typing?.key === key ? typing.seen : (changes.get(key)?.seen ?? [read(key)]) };
			backUp();
		},
		commit,
		cancel() {
			typing = null;
			backUp();
		},
		recover(draft: DocumentDraft<Changes>): boolean {
			const found = Object.entries(draft.content).filter(([key, change]) => !isSettled(change, read(key)));
			if (typing || found.some(([key]) => changes.has(key))) return false;
			for (const [key, change] of found) put(key, change);
			write(new Map(found.map(([key, { now }]) => [key, now])));
			backUp();
			if (backupFailed) return true;
			drafts.discard(draft.key);
			recovery = recovery.filter(({ key }) => key !== draft.key);
			return true;
		},
		keepMine(): Promise<void> {
			for (const [key, theirs] of contested) changes.get(key)?.seen.push(theirs);
			contested.clear();
			backUp();
			return flush();
		},
		takeTheirs() {
			for (const key of contested.keys()) changes.delete(key);
			write(new Map(contested));
			contested.clear();
			backUp();
		},
		get snapshot() {
			return { unsaved: changes.size > 0 || typing !== null, contested, recovery, backupFailed };
		},
	};
}

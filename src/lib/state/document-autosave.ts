/**
 * The autosave: a framework-free save queue for one document a person edits and a server
 * stores under an optimistic-concurrency `version`. Its lifetime is the document, not any one
 * panel — a panel that closes or moves does not cancel the save it started.
 *
 * Contract, whatever the content (spreadsheet cells, an attribute record):
 * - every change is backed up synchronously to a device draft before any network;
 * - saves are debounced, one in flight at a time, each naming the version it was based on;
 * - a stale save (`conflict`) pauses saving — local work is never sent over newer remote work,
 *   and remote work never replaces unsaved local work;
 * - a conflict resolves only by an explicit choice: discard and reload, or `rebase` through a
 *   caller-supplied merge of base, local and remote;
 * - a failed load never enables editing; a failed save keeps the draft and retries on demand;
 * - a save whose answer was lost may have landed: a stale version whose stored content is that
 *   save is this session's own work, not a conflict. A draft the server already holds is dropped,
 *   not offered.
 */
import { canonicalJson } from '#lib/utils/canonical-json.ts';
import type { DocumentDraft, DocumentDrafts } from './document-drafts.ts';

export interface DocumentSnapshot<T> {
	content: T;
	version: number;
}

export type DocumentSave = { status: 'saved'; version: number } | { status: 'conflict' };

export interface DocumentAutosaveOptions<T> {
	load: () => Promise<DocumentSnapshot<T>>;
	save: (snapshot: DocumentSnapshot<T>) => Promise<DocumentSave>;
	drafts: DocumentDrafts<T>;
	apply: (content: T) => void;
	/** Debounce before a change is sent. */
	delayMs?: number;
}

/**
 * Three-way resolution for `rebase`: the content both sides started from (undefined after a stale
 * draft was adopted), this editor's, and the server's. Returns the content to save over the
 * server's version, or null to stay in conflict. "Keep mine" returns `local` only while `remote`
 * is still the text the user was shown, so a third write is a new conflict. Content made of named
 * fields goes through `mergeFields` instead: returning `local` there undoes other writers' fields.
 * `sent` holds the first and the last save without an answer: either may be what the server stored
 * before somebody else wrote, so a field that equals `base` can still be this user's edit.
 */
export type DocumentRebase<T> = (base: T | undefined, local: T, remote: T, sent: readonly T[]) => T | null;

export function createDocumentAutosave<T>(options: DocumentAutosaveOptions<T>) {
	let version = 0;
	let content: T | undefined;
	/** What the server holds at `version` — the base a rebase merges from. Unknown after adopting a stale draft. */
	let confirmed: T | undefined;
	/** The first and the last save without an answer since the last confirmed one. */
	let unanswered: T[] = [];
	let sending: T | undefined;
	let pending: T | null = null;
	let preview: T | null = null;
	let loaded = false;
	let conflict = false;
	let error = false;
	let backupFailed = false;
	let recovery: DocumentDraft<T>[] = [];
	/** The slot recovered from: it goes once this session has its own copy, or has saved or discarded the work. */
	let source: DocumentDraft<T> | undefined;
	let generation = 0;
	let readSequence = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let saving: Promise<void> | undefined;
	const listeners = new Set<() => void>();
	const emit = () => {
		for (const listener of listeners) listener();
	};
	const same = (a: T | undefined, b: T) => canonicalJson(a) === canonicalJson(b);
	const unsaved = () => pending !== null || preview !== null;

	function persist() {
		try {
			const draft = preview ?? pending;
			const sent = [...unanswered, ...(sending === undefined ? [] : [sending])].filter((state) => state !== draft);
			if (draft !== null) options.drafts.write(version, draft, ...(sent.length > 0 ? [sent] : []));
			else options.drafts.clear();
			backupFailed = false;
			if (source) forget(source);
			source = undefined;
		} catch {
			backupFailed = true;
		}
	}

	function startFrom(nextVersion: number, base: T | undefined) {
		version = nextVersion;
		confirmed = base;
		unanswered = [];
	}

	function show(stored: DocumentSnapshot<T>) {
		content = stored.content;
		startFrom(stored.version, content);
		loaded = true;
		conflict = error = false;
		options.apply(content);
	}

	function saved(sent: T, nextVersion: number) {
		startFrom(nextVersion, sent);
		if (pending === sent) pending = null;
		persist();
	}

	function adoptOwnSave(remote: DocumentSnapshot<T>): boolean {
		const own = unanswered.find((sent) => same(sent, remote.content));
		if (own === undefined) return false;
		saved(own, remote.version);
		return true;
	}

	async function refresh() {
		// A read of our own in-flight write must not be mistaken for another writer.
		if (saving) await saving;
		const sequence = ++readSequence;
		const start = generation;
		try {
			const remote = await options.load();
			if (sequence !== readSequence || generation !== start) return;
			if (loaded && unsaved()) {
				if (remote.version !== version && !adoptOwnSave(remote)) conflict = true;
			} else {
				show(remote);
			}
			error = false;
			try {
				recovery = options.drafts.list().filter((draft) => {
					// The tab that left the recovered draft has written on: that is new work, not the copy adopted here.
					if (draft.key === source?.key && !same(source.content, draft.content)) source = undefined;
					// A save of another state may still land after this read.
					const settled = [draft.content, ...(draft.sent ?? [])].every((state) => same(state, remote.content));
					if (!settled) return true;
					options.drafts.discard(draft.key);
					return false;
				});
			} catch {
				backupFailed = true;
			}
		} catch {
			if (sequence === readSequence) error = true;
		}
		emit();
	}

	function schedule() {
		clearTimeout(timer);
		timer = setTimeout(() => {
			void flush();
		}, options.delayMs ?? 1500);
	}

	function change(next: T) {
		if (!loaded) return;
		content = next;
		pending = next;
		preview = null;
		generation++;
		persist();
		emit();
		if (!conflict) schedule();
	}

	function stage(next: T | null) {
		if (!loaded) return;
		preview = next;
		generation++;
		persist();
		emit();
	}

	function flush(): Promise<void> {
		clearTimeout(timer);
		if (saving) return saving;
		if (!loaded || pending === null || conflict) return Promise.resolve();
		error = false;
		generation++;
		// Microtask start ensures `saving` exists even if the transport throws synchronously.
		saving = Promise.resolve()
			.then(async () => {
				while (pending !== null && !conflict) {
					const sent = pending;
					sending = sent;
					try {
						const result = await options.save({ content: sent, version });
						sending = undefined;
						generation++;
						if (result.status === 'conflict') {
							if (unanswered[0] !== undefined && adoptOwnSave(await options.load())) continue;
							conflict = true;
							break;
						}
						saved(sent, result.version);
					} catch {
						sending = undefined;
						unanswered = [unanswered[0] ?? sent, sent];
						error = true;
						break;
					}
				}
			})
			.finally(() => {
				saving = undefined;
				emit();
			});
		emit();
		return saving;
	}

	/** Retire a sibling slot: its work is now this session's, or the user waved it off. */
	function forget(draft: DocumentDraft<T>) {
		try {
			options.drafts.discard(draft.key);
		} catch {
			backupFailed = true;
		}
		recovery = recovery.filter((entry) => entry.key !== draft.key);
	}

	function recover(draft: DocumentDraft<T>) {
		if (!loaded || unsaved() || saving) return;
		// The page that left the draft may have sent it on closing, and earlier states before.
		const own = [draft.content, ...(draft.sent ?? [])];
		conflict = draft.version !== version && !own.some((sent) => same(confirmed, sent));
		// Never silently rebase a draft onto a version somebody else wrote.
		if (conflict) startFrom(draft.version, undefined);
		unanswered = own;
		source = draft;
		options.apply(draft.content);
		change(draft.content);
	}

	async function discardAndReload() {
		clearTimeout(timer);
		if (saving) await saving;
		// Fetch first: an offline reload must not destroy the only copy of local work.
		const start = generation;
		try {
			const remote = await options.load();
			if (generation !== start) return;
			++readSequence;
			pending = preview = null;
			show(remote);
			persist();
		} catch {
			error = true;
		}
		emit();
	}

	/**
	 * Leave a conflict by merging: load the server's content, hand base/local/remote to `resolve`,
	 * and save what it returns on top of the server's version. Refuses — staying in conflict,
	 * changing nothing — when input is still being typed, the load fails,
	 * the user edits meanwhile, or `resolve` returns null.
	 */
	async function rebase(resolve: DocumentRebase<T>): Promise<'merged' | 'unresolved' | 'failed'> {
		clearTimeout(timer);
		if (saving) await saving;
		if (!conflict || preview !== null || content === undefined) return 'unresolved';
		const start = generation;
		let remote: DocumentSnapshot<T>;
		try {
			remote = await options.load();
		} catch {
			error = true;
			emit();
			return 'failed';
		}
		if (generation !== start) return 'unresolved';
		const merged = resolve(confirmed, pending ?? content, remote.content, unanswered);
		if (merged === null) return 'unresolved';
		++readSequence;
		startFrom(remote.version, remote.content);
		conflict = error = false;
		options.apply(merged);
		change(merged);
		await flush();
		return conflict ? 'unresolved' : 'merged';
	}

	return {
		refresh,
		rebase,
		change,
		stage,
		flush,
		recover,
		dismiss(draft: DocumentDraft<T>) {
			forget(draft);
			emit();
		},
		discardAndReload,
		subscribe(listener: () => void) {
			listeners.add(listener);
			listener();
			return () => {
				listeners.delete(listener);
			};
		},
		get snapshot() {
			return {
				loaded,
				conflict,
				error,
				backupFailed,
				recovery,
				saving: !!saving,
				unsaved: unsaved(),
				canRebase: conflict && confirmed !== undefined,
			};
		},
		get draft() {
			return { version, content: preview ?? pending ?? content };
		},
	};
}

export type DocumentAutosave<T> = ReturnType<typeof createDocumentAutosave<T>>;

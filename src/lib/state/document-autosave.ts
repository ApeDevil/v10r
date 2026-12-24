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
 *   save is this session's own work, not a conflict.
 */
import { canonicalJson } from '#lib/utils/canonical-json.ts';
import type { DocumentDraft, DocumentDrafts } from './document-drafts.ts';

const MAX_UNANSWERED_SAVES = 3;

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
 * is still the text the user was shown, so a third write is a new conflict.
 */
export type DocumentRebase<T> = (base: T | undefined, local: T, remote: T) => T | null;

export function createDocumentAutosave<T>(options: DocumentAutosaveOptions<T>) {
	let version = 0;
	let content: T | undefined;
	/** What the server holds at `version` — the base a rebase merges from. Unknown after adopting a stale draft. */
	let confirmed: T | undefined;
	let unanswered: T[] = [];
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
	const unsaved = () => pending !== null || preview !== null;

	function persist() {
		try {
			const draft = preview ?? pending;
			if (draft !== null) options.drafts.write(version, draft);
			else options.drafts.clear();
			backupFailed = false;
			if (source) forget(source);
			source = undefined;
		} catch {
			backupFailed = true;
		}
	}

	function adoptOwnSave(remote: DocumentSnapshot<T>): boolean {
		if (unanswered.length === 0) return false;
		const stored = canonicalJson(remote.content);
		const own = unanswered.find((sent) => canonicalJson(sent) === stored);
		if (own === undefined) return false;
		version = remote.version;
		confirmed = own;
		if (pending === own) pending = null;
		unanswered = [];
		persist();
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
				unanswered = [];
				content = confirmed = remote.content;
				version = remote.version;
				loaded = true;
				conflict = false;
				options.apply(content);
			}
			error = false;
			try {
				recovery = options.drafts.list();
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
					try {
						const result = await options.save({ content: sent, version });
						generation++;
						if (result.status === 'conflict') {
							if (unanswered.length > 0 && adoptOwnSave(await options.load())) continue;
							conflict = true;
							break;
						}
						version = result.version;
						confirmed = sent;
						unanswered = [];
						if (pending === sent) pending = null;
						persist();
					} catch {
						if (!unanswered.includes(sent)) unanswered = [...unanswered, sent].slice(-MAX_UNANSWERED_SAVES);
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
		conflict = draft.version !== version;
		// Never silently rebase a stale draft onto the latest server version.
		version = draft.version;
		if (conflict) confirmed = undefined;
		unanswered = [];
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
			clearTimeout(timer);
			content = confirmed = remote.content;
			version = remote.version;
			pending = preview = null;
			unanswered = [];
			conflict = error = false;
			loaded = true;
			options.apply(content);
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
		const merged = resolve(confirmed, pending ?? content, remote.content);
		if (merged === null) return 'unresolved';
		++readSequence;
		version = remote.version;
		confirmed = remote.content;
		unanswered = [];
		conflict = error = false;
		content = pending = merged;
		generation++;
		options.apply(merged);
		persist();
		emit();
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

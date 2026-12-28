import type { DocumentRef, RevisionToken } from '#lib/workspace/identity.ts';
import {
	beginSave,
	type DocumentSaveState,
	editDocument,
	openedDocument,
	reconcileDocument,
	resolveConflict,
	type SaveStatus,
	saveStatus,
	settleSave,
} from '#lib/workspace/save-state.ts';
import type {
	StorageAnswer,
	StorageRefusal,
	StorageRefusalReason,
	StoredDocument,
	WorkspaceStorage,
} from '#lib/workspace/storage.ts';

/** Ten earlier revisions are kept, so saves nobody asked for keep their distance. */
export const AUTOSAVE = { afterPauseMs: 5_000, apartMs: 30_000 } as const;

export interface DocumentHost {
	readonly storage: WorkspaceStorage;
	onrefused(refusal: StorageRefusal): void;
}

export type DocumentPhase =
	| { name: 'opening' }
	| { name: 'open' }
	/** `recovered` is the newest text the workspace still has of a document that is damaged or gone. */
	| { name: 'refused'; reason: StorageRefusalReason; recovered: string | null };

const isGone = (reason: StorageRefusalReason) => reason === 'missing' || reason === 'damaged';

const lost: StorageRefusal = { status: 'refused', reason: 'failed', stored: 'unknown' };
const dropped: StorageRefusal = { status: 'refused', reason: 'failed', stored: 'unchanged' };

/** One open document of the selected folder. It outlives its panels, so closing or switching never drops text. */
export class LocalDocument {
	readonly ref: DocumentRef;
	path = $state('');
	phase = $state.raw<DocumentPhase>({ name: 'opening' });
	text = $state.raw<DocumentSaveState | null>(null);
	/** The stored version a conflict is about, as it was shown. */
	stored = $state.raw<StoredDocument | null>(null);
	/** Text of the last save, when the document holds something else. */
	lastSave = $state.raw<{ interrupted: boolean; content: string } | null>(null);

	#host: DocumentHost;
	#turn: Promise<unknown> = Promise.resolve();
	#timer: ReturnType<typeof setTimeout> | undefined;
	#dropped = false;
	#savedAt = Number.NEGATIVE_INFINITY;
	#waitingSince: number | null = null;

	constructor(ref: DocumentRef, path: string, host: DocumentHost) {
		this.ref = ref;
		this.path = path;
		this.#host = host;
	}

	get status(): SaveStatus | null {
		return this.text && saveStatus(this.text);
	}

	/** True while leaving the page would lose text. */
	get holdsUnsavedText(): boolean {
		return this.status !== null && this.status !== 'saved' && this.status !== 'only-in-this-tab';
	}

	/** True when saving again by itself does not help and a person has to look. */
	get needsAttention(): boolean {
		return this.status === 'failed' || this.status === 'conflict' || this.status === 'unconfirmed';
	}

	#inTurn<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.#turn.then(work);
		this.#turn = turn.catch(() => undefined);
		return turn;
	}

	/** Work that was still waiting when the document was dropped must not reach a folder connected since. */
	async #ask<T>(request: (storage: WorkspaceStorage) => Promise<StorageAnswer<T>>): Promise<StorageAnswer<T>> {
		if (this.#dropped) return dropped;
		const answer = await request(this.#host.storage).catch(() => lost);
		if (answer.status === 'refused') this.#host.onrefused(answer);
		return answer;
	}

	open = () => this.#inTurn(() => this.#read());

	/** Reads the document again, after another program or a lost connection may have changed it. */
	async #read(): Promise<void> {
		const read = await this.#ask((storage) => storage.readDocument(this.ref));
		if (read.status === 'refused') {
			if (this.text) return;
			const recovered = isGone(read.reason) ? await this.#newestKeptText() : null;
			this.phase = { name: 'refused', reason: read.reason, recovered };
			return;
		}
		if (this.text) return this.#reconcile(read.value);
		this.text = openedDocument(read.value, this.#host.storage.capabilities.lasting);
		this.phase = { name: 'open' };
		await this.#compareWithLastSave(read.value.content);
	}

	#reconcile(found: StoredDocument) {
		if (!this.text) return;
		this.text = reconcileDocument(this.text, found);
		this.stored = this.status === 'conflict' ? found : null;
	}

	async #compareWithLastSave(content: string) {
		if (!this.#host.storage.capabilities.operations.has('check-document')) return;
		const check = await this.#ask((storage) => storage.checkDocument(this.ref));
		if (check.status === 'refused') return;
		const { state, lastSave } = check.value;
		const interrupted = state === 'save-unfinished';
		if ((interrupted || state === 'differs') && lastSave !== null && lastSave !== content)
			this.lastSave = { interrupted, content: lastSave };
	}

	async #newestKeptText(): Promise<string | null> {
		const check = await this.#ask((storage) => storage.checkDocument(this.ref));
		if (check.status === 'done' && check.value.lastSave !== null) return check.value.lastSave;
		const earlier = await this.#ask((storage) => storage.earlierRevisions(this.ref));
		if (earlier.status === 'refused') return null;
		for (const { revision } of earlier.value) {
			const kept = await this.#ask((storage) => storage.readRevision(this.ref, revision));
			if (kept.status === 'done') return kept.value;
		}
		return null;
	}

	/** Nothing can be typed until the person has settled what the last save left behind: a save would replace its text. */
	edit(content: string) {
		if (!this.lastSave) this.#type(content);
	}

	#type(content: string) {
		if (!this.text || content === this.text.content) return;
		this.text = editDocument(this.text, content);
		this.#waitingSince ??= Date.now();
		this.#saveLater();
	}

	#saveLater() {
		clearTimeout(this.#timer);
		if (this.status !== 'unsaved' && this.status !== 'failed' && this.status !== 'saving') return;
		const now = Date.now();
		const paused = Math.min(now + AUTOSAVE.afterPauseMs, (this.#waitingSince ?? now) + AUTOSAVE.apartMs);
		const due = Math.max(paused, this.#savedAt + AUTOSAVE.apartMs);
		this.#timer = setTimeout(() => void this.save(), Math.max(due - now, 0));
	}

	save(): Promise<void> {
		clearTimeout(this.#timer);
		return this.#inTurn(async () => {
			const sent = this.text && beginSave(this.text);
			if (!sent) return;
			this.text = sent;
			this.#waitingSince = null;
			const answer = await this.#ask((storage) => storage.saveDocument(this.ref, sent.content, sent.revision));
			this.#savedAt = Date.now();
			if (!this.text) return;
			this.text = settleSave(this.text, answer);
			if (answer.status === 'done') this.lastSave = null;
			else if (this.status === 'unconfirmed' || this.status === 'conflict') await this.#read();
			if (this.status === 'unsaved') this.#saveLater();
		});
	}

	/** Looks again when a save was not answered, and tries again when it was refused. */
	async retry(): Promise<void> {
		await this.open();
		if (this.status === 'failed' || this.status === 'unsaved') await this.save();
	}

	/** Settles a conflict with the typed text or the stored one, against the version that was shown. */
	async resolve(keep: 'typed' | 'stored'): Promise<void> {
		if (!this.text || !this.stored) return;
		this.text = resolveConflict(this.text, this.stored, keep === 'typed' ? this.text.content : this.stored.content);
		this.stored = null;
		await this.save();
	}

	/** Settles the difference to the last save: with its text, or by saving once more what the document holds. */
	async settleLastSave(use: 'last-save' | 'stored'): Promise<void> {
		const { lastSave } = this;
		if (!lastSave) return;
		if (use === 'last-save') {
			this.#type(lastSave.content);
			return this.save();
		}
		await this.#inTurn(async () => {
			const { text } = this;
			if (!text) return;
			const answer = await this.#ask((storage) => storage.saveDocument(this.ref, text.stored, text.revision));
			if (answer.status === 'refused') return this.#read();
			this.#adopt(answer.value);
			this.lastSave = null;
		});
	}

	#adopt(revision: RevisionToken) {
		if (this.text) this.text = { ...this.text, revision };
	}

	/** Writes a text where the document is damaged or its file is gone. */
	writeAgain(content: string): Promise<void> {
		return this.#inTurn(async () => {
			const answer = await this.#ask((storage) => storage.restoreDocument(this.ref, content));
			if (answer.status === 'refused') return this.#read();
			const written = openedDocument({ content, revision: answer.value }, this.#host.storage.capabilities.lasting);
			this.text = this.text ? { ...written, content: this.text.content } : written;
			this.phase = { name: 'open' };
			this.#saveLater();
		});
	}

	/** Between two saves, so that the next one starts from the moved document. */
	move(path: string): Promise<StorageAnswer<RevisionToken>> {
		return this.#inTurn(async () => {
			const answer = await this.#ask((storage) => storage.moveDocument(this.ref, path));
			if (answer.status === 'done') this.path = path;
			if (!this.text) return answer;
			const read = await this.#ask((storage) => storage.readDocument(this.ref));
			if (read.status === 'refused') return answer;
			if (read.value.content === this.text.stored) this.#adopt(read.value.revision);
			else this.#reconcile(read.value);
			return answer;
		});
	}

	/** An open document is deleted only as it was last seen here; a change by another program refuses with `conflict`. */
	delete(): Promise<StorageAnswer<null>> {
		clearTimeout(this.#timer);
		return this.#inTurn(async () => {
			const expected = this.text?.revision ?? (await this.#currentRevision());
			if (typeof expected !== 'string') return expected;
			return this.#ask((storage) => storage.deleteDocument(this.ref, expected));
		});
	}

	async #currentRevision(): Promise<RevisionToken | StorageRefusal> {
		const read = await this.#ask((storage) => storage.readDocument(this.ref));
		return read.status === 'done' ? read.value.revision : read;
	}

	/** Forgets the text. Whoever calls it has saved it or was told to let it go. */
	drop() {
		clearTimeout(this.#timer);
		this.#dropped = true;
		this.text = null;
		this.phase = { name: 'opening' };
	}
}

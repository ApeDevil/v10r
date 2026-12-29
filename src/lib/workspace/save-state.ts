import type { RevisionToken } from './identity.ts';
import type { StorageAnswer, StorageCapabilities, StorageRefusal, StoredDocument } from './storage.ts';

type SaveObstacle =
	| { kind: 'failed'; refusal: StorageRefusal }
	/** The save was sent and not answered. Only reading the document again can tell. */
	| { kind: 'unconfirmed'; sent: string }
	| { kind: 'conflict' };

export interface DocumentSaveState {
	readonly lasting: StorageCapabilities['lasting'];
	readonly content: string;
	readonly stored: string;
	readonly revision: RevisionToken;
	readonly sending: string | null;
	readonly obstacle: SaveObstacle | null;
}

export type SaveStatus = 'saved' | 'only-in-this-tab' | 'unsaved' | 'saving' | 'failed' | 'unconfirmed' | 'conflict';

export const openedDocument = (
	document: StoredDocument,
	lasting: StorageCapabilities['lasting'],
): DocumentSaveState => ({
	lasting,
	content: document.content,
	stored: document.content,
	revision: document.revision,
	sending: null,
	obstacle: null,
});

export const hasUnsavedText = (state: DocumentSaveState) =>
	state.content !== state.stored || state.sending !== null || state.obstacle?.kind === 'unconfirmed';

export function saveStatus(state: DocumentSaveState): SaveStatus {
	if (state.sending !== null) return 'saving';
	if (state.obstacle) return state.obstacle.kind;
	if (state.content !== state.stored) return 'unsaved';
	return state.lasting === 'tab' ? 'only-in-this-tab' : 'saved';
}

export const canLeaveDocument = (state: DocumentSaveState) => saveStatus(state) === 'saved';

export function editDocument(state: DocumentSaveState, content: string): DocumentSaveState {
	const settled = state.obstacle?.kind === 'failed' && content === state.stored;
	return { ...state, content, obstacle: settled ? null : state.obstacle };
}

/** Null when there is nothing to send, a save is under way, or a conflict or an unconfirmed save must be settled first. */
export function beginSave(state: DocumentSaveState): DocumentSaveState | null {
	const blocked = state.obstacle !== null && state.obstacle.kind !== 'failed';
	if (state.sending !== null || blocked || state.content === state.stored) return null;
	return { ...state, sending: state.content, obstacle: null };
}

export function settleSave(state: DocumentSaveState, answer: StorageAnswer<RevisionToken>): DocumentSaveState {
	const sent = state.sending;
	if (sent === null) return state;
	const idle = { ...state, sending: null };
	if (answer.status === 'done') return { ...idle, stored: sent, revision: answer.value };
	if (answer.stored === 'unknown') return { ...idle, obstacle: { kind: 'unconfirmed', sent } };
	if (answer.reason === 'conflict') return { ...idle, obstacle: { kind: 'conflict' } };
	return state.content === state.stored ? idle : { ...idle, obstacle: { kind: 'failed', refusal: answer } };
}

/**
 * Compares a fresh read with what this editor knows. It never touches the person's unsaved text. A file that was only
 * touched, as synchronizing or copying does, is at another revision with the same text and is no conflict.
 */
export function reconcileDocument(state: DocumentSaveState, found: StoredDocument): DocumentSaveState {
	if (state.sending !== null) return state;
	const adopted = { ...state, stored: found.content, revision: found.revision, obstacle: null };
	if (state.content === found.content) return adopted;
	if (state.obstacle?.kind === 'unconfirmed' && found.content === state.obstacle.sent) return adopted;
	if (found.content === state.stored) {
		return { ...state, revision: found.revision, obstacle: state.obstacle?.kind === 'failed' ? state.obstacle : null };
	}
	const untouched = state.content === state.stored && state.obstacle === null;
	return untouched ? { ...adopted, content: found.content } : { ...state, obstacle: { kind: 'conflict' } };
}

/**
 * Settles a conflict with the version the person was shown and the text they chose: theirs, the stored one or a merge.
 * If the document changed again since `shown`, the next save is a new conflict.
 */
export function resolveConflict(state: DocumentSaveState, shown: StoredDocument, chosen: string): DocumentSaveState {
	if (state.obstacle?.kind !== 'conflict') return state;
	return { ...state, content: chosen, stored: shown.content, revision: shown.revision, obstacle: null };
}

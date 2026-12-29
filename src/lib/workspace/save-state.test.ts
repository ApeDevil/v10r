import { describe, expect, it } from 'vitest';
import type { RevisionToken } from './identity.ts';
import {
	beginSave,
	canLeaveDocument,
	type DocumentSaveState,
	editDocument,
	hasUnsavedText,
	openedDocument,
	reconcileDocument,
	resolveConflict,
	saveStatus,
	settleSave,
} from './save-state.ts';
import type { StorageRefusal, StorageRefusalReason } from './storage.ts';

const at = (content: string, revision: string) => ({ content, revision: revision as RevisionToken });
const refused = (reason: StorageRefusalReason, stored: StorageRefusal['stored'] = 'unchanged') =>
	({ status: 'refused', reason, stored }) as const;
const done = (revision: string) => ({ status: 'done', value: revision as RevisionToken }) as const;

const opened = openedDocument(at('first', 'r1'), 'stored');
const sent = (state: DocumentSaveState) => {
	const sending = beginSave(state);
	if (!sending) throw new Error('nothing was sent');
	return sending;
};
const conflicted = settleSave(sent(editDocument(opened, 'mine')), refused('conflict'));

describe('what the person is told', () => {
	it('says saved only after the storage answered', () => {
		const typed = editDocument(opened, 'second');
		const saving = sent(typed);
		const saved = settleSave(saving, done('r2'));
		expect([opened, typed, saving, saved].map(saveStatus)).toEqual(['saved', 'unsaved', 'saving', 'saved']);
		expect([opened, typed, saving, saved].map(canLeaveDocument)).toEqual([true, false, false, true]);
	});

	it('never says saved where nothing outlives the tab', () => {
		const inTab = openedDocument(at('first', 'r1'), 'tab');
		const kept = settleSave(sent(editDocument(inTab, 'second')), done('r2'));
		expect([saveStatus(kept), canLeaveDocument(kept)]).toEqual(['only-in-this-tab', false]);
	});

	it('stays unsaved when typing went on during the save', () => {
		const state = settleSave(editDocument(sent(editDocument(opened, 'second')), 'third'), done('r2'));
		expect([saveStatus(state), state.stored, state.content]).toEqual(['unsaved', 'second', 'third']);
	});

	it('counts typing back to the old text during a save as unsaved until it is stored', () => {
		const state = editDocument(sent(editDocument(opened, 'second')), 'first');
		expect(hasUnsavedText(state)).toBe(true);
		expect(saveStatus(settleSave(state, done('r2')))).toBe('unsaved');
		expect(saveStatus(settleSave(state, refused('no-space')))).toBe('saved');
	});
});

describe('one save at a time', () => {
	it('sends nothing while saving, unchanged, in conflict or unconfirmed', () => {
		const saving = sent(editDocument(opened, 'second'));
		const unconfirmed = settleSave(saving, refused('failed', 'unknown'));
		for (const state of [opened, editDocument(saving, 'third'), conflicted, unconfirmed])
			expect(beginSave(state)).toBeNull();
	});

	it('may send again after a failure', () => {
		const failed = settleSave(sent(editDocument(opened, 'second')), refused('access-lost'));
		expect(saveStatus(failed)).toBe('failed');
		expect(saveStatus(sent(failed))).toBe('saving');
	});
});

describe('reading the document again', () => {
	const unconfirmed = settleSave(sent(editDocument(opened, 'second')), refused('failed', 'unknown'));

	it('learns that an unconfirmed save landed, did not land, or was overtaken', () => {
		const landed = reconcileDocument(unconfirmed, at('second', 'r2'));
		expect([saveStatus(landed), landed.revision]).toEqual(['saved', 'r2']);
		expect(saveStatus(reconcileDocument(unconfirmed, at('first', 'r1')))).toBe('unsaved');
		expect(saveStatus(reconcileDocument(unconfirmed, at('theirs', 'r9')))).toBe('conflict');
	});

	it('shows a newer text when nothing is unsaved, and keeps unsaved text as a conflict', () => {
		expect(reconcileDocument(opened, at('theirs', 'r2'))).toMatchObject({ content: 'theirs', revision: 'r2' });
		const kept = reconcileDocument(editDocument(opened, 'mine'), at('theirs', 'r2'));
		expect([saveStatus(kept), kept.content]).toEqual(['conflict', 'mine']);
	});

	it('sees no conflict in a file that was only touched', () => {
		const typed = reconcileDocument(conflicted, at('first', 'r2'));
		expect([saveStatus(typed), typed.content]).toEqual(['unsaved', 'mine']);
		expect(sent(typed)).toMatchObject({ sending: 'mine', revision: 'r2' });
	});

	it('ignores a read that overlaps a save', () => {
		const saving = sent(editDocument(opened, 'second'));
		expect(reconcileDocument(saving, at('second', 'r2'))).toBe(saving);
	});
});

describe('settling a conflict', () => {
	const shown = at('theirs', 'r2');

	it('keeps the typed text until the person chooses', () => {
		expect([saveStatus(conflicted), conflicted.content]).toEqual(['conflict', 'mine']);
		expect(resolveConflict(opened, shown, 'x')).toBe(opened);
	});

	it('takes theirs, or sends mine or a merge against the version that was shown', () => {
		const theirs = resolveConflict(conflicted, shown, 'theirs');
		expect([saveStatus(theirs), theirs.content]).toEqual(['saved', 'theirs']);
		for (const chosen of ['mine', 'theirs and mine'])
			expect(sent(resolveConflict(conflicted, shown, chosen))).toMatchObject({ sending: chosen, revision: 'r2' });
	});
});

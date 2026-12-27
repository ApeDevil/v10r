/**
 * One page load of a drafted form: follows a Superforms form and keeps `form-draft.ts` in step.
 *
 * - Every change is stored in the same task that made it. There is no debounce, so a crash loses
 *   nothing that was already on the page.
 * - A stored draft is OFFERED, never applied on its own. Restoring fills the fields nobody touched
 *   since; a field with a newer value is reported as contested and replaced only on request.
 * - An answered submit ends the draft only when the server accepted it. Superforms writes either
 *   answer over the form and calls it clean, so what was typed while the request ran is put back,
 *   and a refused submit stays a draft.
 * - When the page's data is refreshed under unsent input, Superforms replaces that input too. It
 *   becomes an offer, also where the browser refused to store it.
 * - Drafts belong to the account that is signed in now. When it changes under an open page, the page
 *   lets go of the earlier account's drafts and keeps only what is typed from then on.
 */
import type { SuperFormEvents } from 'sveltekit-superforms/client';
import { changedFields, compareDraft, type FormDraft, type FormDraftStore } from './form-draft.ts';

/** The parts of a `superForm()` result a draft needs. */
export interface DraftableForm<T extends Record<string, unknown>> {
	form: {
		subscribe(run: (data: T) => void): () => void;
		set(data: T, options?: { taint?: boolean }): void;
	};
	/** Undefined once Superforms has replaced the data, an object while a person edits it. */
	tainted: { subscribe(run: (tainted: unknown) => void): () => void };
}

export interface DraftOffer {
	savedAt: number;
	/** Whether the draft holds fields that can go back without replacing a newer value. */
	restorable: boolean;
	/** Drafted values whose field got another value since. */
	contested: { field: string; drafted: unknown }[];
}

export type DraftSubmissionEvents = Required<
	Pick<SuperFormEvents<Record<string, unknown>, unknown>, 'onSubmit' | 'onUpdate' | 'onUpdated'>
>;

const copy = <T>(data: T): T => JSON.parse(JSON.stringify(data));

export function createFormDraftRecovery<T extends Record<string, unknown>>(
	sf: DraftableForm<T>,
	currentOwner: () => string | null,
	openStore: (owner: string | null) => FormDraftStore<T>,
	notify: () => void,
) {
	let owner = currentOwner();
	let store = openStore(owner);
	let current = read(sf.form);
	// `$form.field = …` edits the store's object in place, so the baseline has to be a copy.
	let base = copy(current);
	let waiting: FormDraft<T>[] = [];
	let offered: FormDraft<T> | undefined;
	let offer: DraftOffer | null = null;
	let writeFailed = false;
	let sent: T | null = null;
	let answer: 'accepted' | 'refused' | null = null;
	let late: Partial<T> = {};

	const saveFailed = () => writeFailed || !store.holdsAll();

	const differs = (draft: FormDraft<T>) => {
		const { restorable, contested } = compareDraft(draft, current);
		return Object.keys(restorable).length + Object.keys(contested).length > 0;
	};

	function present(): void {
		offered = waiting.find(differs);
		if (offered) {
			const { restorable, contested } = compareDraft(offered, current);
			offer = {
				savedAt: offered.savedAt,
				restorable: Object.keys(restorable).length > 0,
				contested: Object.entries(contested).map(([field, drafted]) => ({ field, drafted })),
			};
		} else offer = null;
		notify();
	}

	function forget(draft: FormDraft<T>): void {
		store.discard(draft.key);
		waiting = waiting.filter((other) => other !== draft);
	}

	function startOver(): void {
		store.clear();
		base = copy(current);
		writeFailed = false;
	}

	function followOwner(): void {
		const next = currentOwner();
		if (next === owner) return;
		owner = next;
		store = openStore(owner);
		waiting = store.list();
		base = copy(current);
		writeFailed = false;
		sent = answer = null;
		late = {};
		present();
	}

	function follow(data: T): void {
		current = data;
		followOwner();
		if (read(sf.tainted) !== undefined) {
			if (sent) late = changedFields(current, sent);
			writeFailed = !store.write(current, base);
		} else if (answer !== 'refused') {
			if (!answer) {
				store.handOver();
				waiting = store.list();
				for (const draft of waiting) if (draft.inMemory && !differs(draft)) forget(draft);
			}
			startOver();
		}
		present();
	}

	const submission: DraftSubmissionEvents = {
		onSubmit() {
			sent = copy(current);
			answer = null;
			late = {};
		},
		onUpdate({ form, result }) {
			answer = form.valid && result.type === 'success' ? 'accepted' : 'refused';
			if (answer === 'refused') sent = null;
		},
		onUpdated() {
			const typed = late;
			sent = answer = null;
			late = {};
			if (Object.keys(typed).length > 0) sf.form.set({ ...current, ...typed }, { taint: true });
		},
	};

	return {
		submission,
		followOwner,
		get offer() {
			return offer;
		},
		get saveFailed() {
			return saveFailed();
		},
		/** Start following the form; returns the way to stop. */
		open(): () => void {
			current = read(sf.form);
			followOwner();
			waiting = store.list();
			// The data this page was loaded with already holds these, so they were saved.
			for (const draft of waiting) if (!differs(draft)) forget(draft);
			return sf.form.subscribe(follow);
		},
		restore(replaceNewer = false): void {
			const draft = offered;
			if (!draft) return;
			const { restorable, contested } = compareDraft(draft, current);
			sf.form.set({ ...current, ...restorable, ...(replaceNewer && contested) }, { taint: true });
			// The stored copy goes only once this page load holds all of it.
			if (!differs(draft) && (draft.inMemory || !saveFailed())) forget(draft);
			present();
		},
		discard(): void {
			if (offered) forget(offered);
			present();
		},
		clear(): void {
			startOver();
			present();
		},
	};
}

function read<V>(store: { subscribe(run: (value: V) => void): () => void }): V {
	let value!: V;
	store.subscribe((next) => {
		value = next;
	})();
	return value;
}

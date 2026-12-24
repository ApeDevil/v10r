/**
 * A Superforms form bound to its browser drafts: `form-draft-recovery.ts` as component state.
 *
 * Call during component initialisation, after `superForm(...)`, and pass `submission` to the form's
 * `enhance`. Storage is touched only in `$effect`, so the server render and the first client render
 * agree (no draft on either), and the offer appears once the page is interactive.
 *
 * ```ts
 * const sf = superForm(data.form, { validators: valibotClient(schema) });
 * const draft = createFormDraft(sf, { formId: 'profile', owner: data.user?.id ?? null });
 * // <form method="POST" use:enhance={draft.submission}>
 * ```
 */
import { untrack } from 'svelte';
import { browser } from '$app/env';
import { createFormDraftStore } from './form-draft';
import {
	createFormDraftRecovery,
	type DraftableForm,
	type DraftOffer,
	type DraftSubmissionEvents,
} from './form-draft-recovery';

export interface FormDraftOptions<T> {
	/** Names the record too when one form edits many (`product:42`), inside a `{#key}` for that record. */
	formId: string;
	owner: string | null;
	version?: number;
	exclude?: readonly (keyof T & string)[];
	storage?: () => Storage | null;
}

export interface FormDraftBinding {
	/** A stored draft that differs from the form, waiting for the person to decide. */
	readonly offer: DraftOffer | null;
	/** True when the last write could not keep every change — the only case where leaving loses work. */
	readonly saveFailed: boolean;
	/** For the form's `use:enhance`: ends the draft on an accepted submit and keeps later typing. */
	readonly submission: DraftSubmissionEvents;
	/** Put the draft back; `replaceNewer` also into the contested fields. */
	restore(replaceNewer?: boolean): void;
	discard(): void;
	/** Forget what is on the form — for an accepted submit that redirects, and for a reset button. */
	clear(): void;
}

export function createFormDraft<T extends Record<string, unknown>>(
	sf: DraftableForm<T>,
	options: FormDraftOptions<T>,
): FormDraftBinding {
	let template!: T;
	sf.form.subscribe((data) => {
		template = $state.snapshot(data) as T;
	})();
	const store = createFormDraftStore<T>({
		...options,
		template,
		storage: options.storage ?? (() => (browser ? window.localStorage : null)),
	});
	const recovery = createFormDraftRecovery(sf, store, () => {
		offer = recovery.offer;
		saveFailed = recovery.saveFailed;
	});
	let offer = $state.raw<DraftOffer | null>(null);
	let saveFailed = $state(false);

	$effect(() => untrack(() => recovery.open()));

	return {
		get offer() {
			return offer;
		},
		get saveFailed() {
			return saveFailed;
		},
		submission: recovery.submission,
		restore: recovery.restore,
		discard: recovery.discard,
		clear: recovery.clear,
	};
}

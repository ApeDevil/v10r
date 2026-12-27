import { createDocumentAutosave } from '#lib/state/document-autosave.ts';
import { createDocumentDrafts } from '#lib/state/document-drafts.ts';
import { type ContestedField, type FieldChoice, mergeFields } from '#lib/state/field-merge.ts';

export type Trip = Record<'title' | 'city' | 'days', string>;

const FIELDS = ['title', 'city', 'days'] as const;
const ADDRESS = '/api/shared-trip';

const isTrip = (content: unknown): content is Trip =>
	typeof content === 'object' && content !== null && FIELDS.every((field) => field in content);

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}) =>
	Object.assign(document.createElement(tag), props);

/** Puts an editor for the shared trip on the page: the accepted state modules, joined the way a feature joins them. */
export function openTripEditor() {
	const inputs = Object.fromEntries(FIELDS.map((field) => [field, element('input', { ariaLabel: `Trip ${field}` })]));
	const status = element('p', { role: 'status', ariaLabel: 'Trip status' });
	const actions = element('div');
	const editor = element('section', { ariaLabel: 'Trip' });
	editor.append(...Object.values(inputs), status, actions);
	editor.style.cssText = 'position: fixed; inset: 0 auto auto 50%; z-index: 9999';
	document.body.append(editor);

	let contested: ContestedField[] = [];
	let choices: FieldChoice[] = [];
	const autosave = createDocumentAutosave<Trip>({
		drafts: createDocumentDrafts(() => localStorage, {
			namespace: 'shared-trip',
			userId: 'ada',
			fileId: 'trip',
			writerId: crypto.randomUUID(),
			accepts: isTrip,
		}),
		apply: (trip) => {
			for (const field of FIELDS) inputs[field].value = trip[field];
		},
		load: async () => (await fetch(ADDRESS)).json(),
		async save({ content, version }) {
			const answer = await fetch(ADDRESS, { method: 'PUT', body: JSON.stringify({ content, version }) });
			if (answer.status === 409) return { status: 'conflict' };
			return { status: 'saved', version: (await answer.json()).version };
		},
	});

	const combine = () =>
		autosave.rebase((base, local, remote, sent) => {
			const merge = mergeFields({ base, local, remote, sent }, choices);
			contested = merge.contested;
			return merge.content;
		});
	const choose = (field: ContestedField, keep: FieldChoice['keep']) => {
		choices = [...choices, { ...field, keep }];
		void combine().then(draw);
	};
	const action = (label: string, onclick: () => void) => element('button', { textContent: label, onclick });

	function draw() {
		const { loaded, conflict, error, saving, unsaved, recovery } = autosave.snapshot;
		if (!conflict) contested = [];
		status.textContent = !loaded
			? 'Loading'
			: conflict
				? 'Changed elsewhere'
				: error
					? 'Not saved'
					: saving || unsaved
						? 'Saving'
						: 'Saved';
		actions.replaceChildren(
			...(error ? [action('Save again', () => void autosave.flush())] : []),
			...(conflict ? [action('Combine', () => void combine().then(draw))] : []),
			...contested.flatMap((field) => [
				action(`Keep my ${field.field}: ${field.mine}`, () => choose(field, 'mine')),
				action(`Keep their ${field.field}: ${field.theirs}`, () => choose(field, 'theirs')),
			]),
			...recovery.map((draft) => action('Restore draft', () => autosave.recover(draft))),
		);
	}

	editor.addEventListener('input', () => {
		autosave.change(Object.fromEntries(FIELDS.map((field) => [field, inputs[field].value])) as Trip);
	});
	window.addEventListener('beforeunload', (event) => {
		if (autosave.snapshot.unsaved) event.preventDefault();
	});
	autosave.subscribe(draw);
	void autosave.refresh();
}

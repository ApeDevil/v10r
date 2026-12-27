import { createDocumentAutosave, type DocumentSave, type DocumentSnapshot } from './document-autosave.ts';
import { type ContestedField, type FieldChoice, mergeFields } from './field-merge.ts';

export type Trip = { title?: string; city?: string; days?: number };

const START: Trip = { title: 'Trip', city: 'Bonn', days: 2 };

/** One document on a server that checks versions, and the editors people have open on it. */
export function sharedTrip(merge: typeof mergeFields<Trip> = mergeFields) {
	const server: DocumentSnapshot<Trip> = { content: START, version: 0 };
	const write = (fields: Trip) => {
		server.content = { ...server.content, ...fields };
		server.version++;
	};
	async function open() {
		let loseNextAnswer = false;
		let beforeNextSave = () => {};
		const editor = createDocumentAutosave<Trip>({
			load: async () => ({ ...server }),
			save: async ({ content, version }): Promise<DocumentSave> => {
				beforeNextSave();
				beforeNextSave = () => {};
				if (version !== server.version) return { status: 'conflict' };
				server.content = content;
				server.version++;
				if (loseNextAnswer) {
					loseNextAnswer = false;
					throw new Error('no answer');
				}
				return { status: 'saved', version: server.version };
			},
			drafts: { write: () => {}, clear: () => {}, discard: () => {}, list: () => [] },
			apply: () => {},
			delayMs: 1_000_000,
		});
		await editor.refresh();
		let contested: ContestedField[] = [];
		return {
			editor,
			edit(fields: Trip) {
				editor.change({ ...editor.draft.content, ...fields });
				return editor.flush();
			},
			resolve(choices: FieldChoice[] = []) {
				return editor.rebase((base, local, remote, sent) => {
					const merged = merge({ base, local, remote, sent }, choices);
					contested = merged.contested;
					return merged.content;
				});
			},
			loseNextAnswer: () => {
				loseNextAnswer = true;
			},
			beforeNextSave: (run: () => void) => {
				beforeNextSave = run;
			},
			get contested() {
				return contested;
			},
		};
	}
	return { server, write, open };
}

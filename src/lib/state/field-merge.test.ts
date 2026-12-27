import { describe, expect, it } from 'vitest';
import {
	createDocumentAutosave,
	type DocumentRebase,
	type DocumentSave,
	type DocumentSnapshot,
} from './document-autosave.ts';
import { type ContestedField, type FieldChoice, mergeFields } from './field-merge.ts';

type Trip = { title?: string; city?: string; days?: number };

const START: Trip = { title: 'Trip', city: 'Bonn', days: 2 };

function sharedTrip() {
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
					const merge = mergeFields({ base, local, remote, sent }, choices);
					contested = merge.contested;
					return merge.content;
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

const keep = (side: FieldChoice['keep'], fields: ContestedField[]): FieldChoice[] =>
	fields.map((field) => ({ ...field, keep: side }));

describe('two writers of one document with named fields', () => {
	async function collide(first: Trip, second: Trip) {
		const trip = sharedTrip();
		const [ada, bob] = [await trip.open(), await trip.open()];
		await ada.edit(first);
		await bob.edit(second);
		expect(bob.editor.snapshot).toMatchObject({ conflict: true, unsaved: true });
		return { ...trip, bob };
	}

	it('lose the first edit when the whole stale document is sent again on the new version', async () => {
		const { server, bob } = await collide({ title: 'Rhine' }, { days: 5 });
		const sendMineAgain: DocumentRebase<Trip> = (_base, local) => local;
		expect(await bob.editor.rebase(sendMineAgain)).toBe('merged');
		expect(server.content).toEqual({ title: 'Trip', city: 'Bonn', days: 5 });
	});

	it('keep both edits of different fields', async () => {
		const { server, bob } = await collide({ title: 'Rhine' }, { days: 5 });
		expect(await bob.resolve()).toBe('merged');
		expect(server.content).toEqual({ title: 'Rhine', city: 'Bonn', days: 5 });
		expect(bob.editor.draft).toEqual(server);
		expect(bob.editor.snapshot).toMatchObject({ conflict: false, unsaved: false });
	});

	it.each([
		{ side: 'mine' as const, title: 'Mosel' },
		{ side: 'theirs' as const, title: 'Rhine' },
	])('store nothing for a field both changed until the user keeps $side', async ({ side, title }) => {
		const { server, bob } = await collide({ title: 'Rhine', city: 'Koblenz' }, { title: 'Mosel', days: 5 });
		expect(await bob.resolve()).toBe('unresolved');
		expect(bob.contested).toEqual([{ field: 'title', mine: 'Mosel', theirs: 'Rhine' }]);
		expect(server.version).toBe(1);
		expect(bob.editor.draft.content).toEqual({ title: 'Mosel', city: 'Bonn', days: 5 });

		expect(await bob.resolve(keep(side, bob.contested))).toBe('merged');
		expect(server.content).toEqual({ title, city: 'Koblenz', days: 5 });
	});

	it('ask again when a third write changes the contested field after it was shown', async () => {
		const { server, write, bob } = await collide({ title: 'Rhine' }, { title: 'Mosel' });
		await bob.resolve();
		const chosen = keep('mine', bob.contested);
		write({ title: 'Ahr' });
		expect(await bob.resolve(chosen)).toBe('unresolved');
		expect(bob.contested).toEqual([{ field: 'title', mine: 'Mosel', theirs: 'Ahr' }]);
		expect(server.content.title).toBe('Ahr');
	});

	it('keep a third write to another field, and the choice, when it lands before the merged save', async () => {
		const { server, write, bob } = await collide({ title: 'Rhine' }, { title: 'Mosel' });
		await bob.resolve();
		bob.beforeNextSave(() => write({ city: 'Trier' }));
		expect(await bob.resolve(keep('mine', bob.contested))).toBe('unresolved');
		expect(server.content).toEqual({ title: 'Rhine', city: 'Trier', days: 2 });
		expect(await bob.resolve()).toBe('merged');
		expect(server.content).toEqual({ title: 'Mosel', city: 'Trier', days: 2 });
	});

	it('ask before dropping an edit turned back after a save whose answer was lost', async () => {
		const trip = sharedTrip();
		const bob = await trip.open();
		bob.loseNextAnswer();
		await bob.edit({ title: 'Mosel' });
		trip.write({ title: 'Mosel, revised', city: 'Trier' });
		await bob.edit({ title: 'Trip' });
		expect(await bob.resolve()).toBe('unresolved');
		expect(bob.contested).toEqual([{ field: 'title', mine: 'Trip', theirs: 'Mosel, revised' }]);
	});

	it('store an edit turned back after a lost answer when the others changed another field', async () => {
		const trip = sharedTrip();
		const bob = await trip.open();
		bob.loseNextAnswer();
		await bob.edit({ title: 'Mosel' });
		trip.write({ city: 'Trier' });
		await bob.edit({ title: 'Trip' });
		expect(bob.editor.snapshot.conflict).toBe(true);
		expect(await bob.resolve()).toBe('merged');
		expect(trip.server.content).toEqual({ title: 'Trip', city: 'Trier', days: 2 });
	});
});

describe('the merge of one field', () => {
	const values = [undefined, 'a', 'b', 'c'];
	const document = (name: string | undefined) => (name === undefined ? {} : { name });
	const everyCase = values.flatMap((base) =>
		values.flatMap((local) => values.map((remote) => ({ base, local, remote }))),
	);

	it('takes the only change, and never drops one of two different changes unasked', () => {
		for (const { base, local, remote } of everyCase) {
			const merge = mergeFields({
				base: document(base),
				local: document(local),
				remote: document(remote),
				sent: [],
			});
			const isClash = local !== base && remote !== base && local !== remote;
			const only = local === base ? remote : local;
			expect(merge, JSON.stringify({ base, local, remote })).toEqual(
				isClash
					? { content: null, contested: [{ field: 'name', mine: local, theirs: remote }] }
					: { content: document(only), contested: [] },
			);
		}
	});

	it('leaves every difference to the user when the base is unknown', () => {
		for (const { local, remote } of everyCase) {
			const merge = mergeFields({
				base: undefined,
				local: document(local),
				remote: document(remote),
				sent: [document(local)],
			});
			expect(merge.contested).toHaveLength(local === remote ? 0 : 1);
		}
	});

	it('compares nested values by content and keeps names that objects inherit', () => {
		const base = { place: { lat: 1, lon: 2 } };
		const local = { place: { lon: 2, lat: 1 }, constructor: 'mine' };
		const remote = { place: { lat: 1, lon: 3 } };
		expect(mergeFields<object>({ base, local, remote, sent: [] }).content).toEqual({
			place: { lat: 1, lon: 3 },
			constructor: 'mine',
		});
	});
});

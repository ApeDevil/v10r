import { describe, expect, it } from 'vitest';
import { EDITORS } from './editors.ts';
import { everyOrder, type Situation } from './every-order.ts';
import { incrementalEditor } from './incremental-editor.svelte.ts';
import { type Cost, runTrace } from './interaction-trace.ts';
import type { SheetEditorFactory } from './sheet-editor.ts';
import { sheetStorage } from './sheet-server.ts';

const INTERRUPTED: Situation = { steps: 4, tabs: 1, interruptions: true };
const TWO_TABS: Situation = { steps: 3, tabs: 2, interruptions: false };

const DELAYED: Situation = { steps: 5, tabs: 1, interruptions: false, delays: true };

const SOUND = {
	lost: 0,
	overruled: 0,
	replacedUnseen: 0,
	conflictWithNobody: 0,
	conflictWithoutOverlap: 0,
	offeredToStrangers: 0,
	stuck: 0,
};

const incremental = incrementalEditor();

describe('ownership and conflicts in every order of events', { timeout: 30_000 }, () => {
	it.each([
		'incremental',
		'incremental, whole saves',
	] as const)('%s: nothing lost, only real conflicts', async (name) => {
		expect(await everyOrder(EDITORS[name], INTERRUPTED)).toEqual({ ...SOUND, orders: 2025, shortest: {} });
		expect(await everyOrder(EDITORS[name], TWO_TABS)).toMatchObject(SOUND);
		expect(await everyOrder(EDITORS[name], DELAYED)).toMatchObject(SOUND);
	});

	it.each([
		'current',
		'current, joining cells',
	] as const)('%s: nothing lost, but edits of different cells conflict', async (name) => {
		const found = await everyOrder(EDITORS[name], INTERRUPTED);
		expect(found).toMatchObject({ ...SOUND, conflictWithoutOverlap: expect.any(Number), orders: 2037 });
		expect(found.conflictWithoutOverlap).toBeGreaterThan(0);
		expect(await everyOrder(EDITORS[name], TWO_TABS)).toMatchObject(SOUND);
		expect(await everyOrder(EDITORS[name], DELAYED)).toMatchObject(SOUND);
	});

	it.each([
		'current',
		'incremental',
	] as const)('%s: recovering keeps what the other tab typed meanwhile', async (name) => {
		const storage = sheetStorage();
		const open = async () => {
			const editor = EDITORS[name]({
				load: async () => ({ cells: {}, version: 1 }),
				save: async () => ({ status: 'conflict' }),
				storage,
				user: 'ada',
				file: 'budget',
			});
			await editor.open();
			return editor;
		};
		const typing = await open();
		typing.type('A1', 'listed');
		typing.commit();
		const recovering = await open();
		typing.type('A1', 'newer');
		typing.commit();
		recovering.recover();
		expect(recovering.shown('A1')).toBe('listed');
		const next = await open();
		expect(next.status.offers).toBe(2);
	});

	it('minimal: loses text and conflicts with nobody', async () => {
		expect((await everyOrder(EDITORS.minimal, INTERRUPTED)).shortest).toMatchObject({
			lost: 'types A1, then crashes, then types B1',
			conflictWithNobody: 'types A1, then saves, then loses the answer',
		});
		expect((await everyOrder(EDITORS.minimal, TWO_TABS)).shortest.lost).toBe(
			'tab 1 types A1, then tab 2 types A1, then tab 2 crashes',
		);
		expect((await everyOrder(EDITORS.minimal, DELAYED)).shortest.overruled).toBe('refreshes, then types B1');
	});

	type PlantedFault = { fault: string; found: keyof typeof SOUND; steps?: number; create: SheetEditorFactory };
	const noticesFault = async ({ create, found, steps = 3 }: PlantedFault) => {
		expect((await everyOrder(create, { ...INTERRUPTED, steps }))[found]).toBeGreaterThan(0);
	};

	it.each<PlantedFault>([
		{
			fault: 'every save claims the newest version',
			found: 'replacedUnseen',
			create: (ports) =>
				incremental({
					...ports,
					save: async (save) => ports.save({ ...save, version: (await ports.load()).version }),
				}),
		},
		{
			fault: 'the device keeps no draft',
			found: 'lost',
			create: (ports) => incremental({ ...ports, storage: { ...sheetStorage(), setItem() {} } }),
		},
		{
			fault: 'drafts are not kept apart by person',
			found: 'offeredToStrangers',
			create: (ports) => incremental({ ...ports, user: 'everybody' }),
		},
	])('the search notices when $fault', noticesFault);

	it.each<PlantedFault>([
		{
			fault: 'a draft forgets what was sent',
			found: 'conflictWithNobody',
			steps: 5,
			create: (ports) => {
				const { storage } = ports;
				const forgetful: Storage = {
					get length() {
						return storage.length;
					},
					key: (index) => storage.key(index),
					getItem: (key) => storage.getItem(key),
					removeItem: (key) => storage.removeItem(key),
					clear: () => storage.clear(),
					setItem(key, value) {
						const draft = JSON.parse(value);
						for (const change of Object.values<{ seen: unknown[] }>(draft.content)) change.seen.length = 1;
						storage.setItem(key, JSON.stringify(draft));
					},
				};
				return incremental({ ...ports, storage: forgetful });
			},
		},
	])('the search notices when $fault', noticesFault, 20_000);
});

describe('the same edits through each editor', () => {
	const total = async (create: SheetEditorFactory) => {
		const steps = await runTrace(create, { cells: 1300, storage: sheetStorage() });
		const sum = (key: keyof Cost) => steps.reduce((all, { cost }) => all + cost[key], 0);
		return { sent: sum('sent'), backedUp: sum('backedUp'), decisions: sum('decisions'), retyped: sum('retyped') };
	};

	it('cost no retyping and two decisions when only changes are kept', async () => {
		expect(await total(EDITORS.incremental)).toMatchObject({ decisions: 2, retyped: 0 });
		expect(await total(EDITORS.current)).toMatchObject({ decisions: 4, retyped: 5 });
		expect(await total(EDITORS['current, joining cells'])).toMatchObject({ decisions: 4, retyped: 3 });
		expect(await total(EDITORS.minimal)).toMatchObject({ decisions: 4, retyped: 5 });
	});

	it('back up and send a hundredth of the text when only changes are kept', async () => {
		const [whole, changes] = [await total(EDITORS.current), await total(EDITORS.incremental)];
		expect(changes.backedUp).toBeLessThan(whole.backedUp / 100);
		expect(changes.sent).toBeLessThan(whole.sent / 100);
	});
});

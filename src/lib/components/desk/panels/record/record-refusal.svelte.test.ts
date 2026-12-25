import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOpenRecord } from '#lib/components/composites/attributes/index.ts';
import { coreAttributeKinds, createAttributeEngine, emptyAttributeRecord } from '#lib/dynamic-attributes/index.ts';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('#lib/api.ts', () => ({ apiFetch }));

const { createDeskRecordStore } = await import('./record-store.ts');

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

async function open() {
	const engine = createAttributeEngine(coreAttributeKinds);
	const drafts = { list: () => [], write: vi.fn(), clear: vi.fn(), discard: vi.fn() };
	const session = createOpenRecord({
		engine,
		store: createDeskRecordStore('fil_test', { kinds: engine.kinds, limits: engine.limits }),
		drafts: drafts as never,
		delayMs: 60_000,
	});
	apiFetch.mockResolvedValueOnce(answer(200, { data: { record: { document: emptyAttributeRecord(), version: 4 } } }));
	await session.autosave.refresh();
	return { session, drafts };
}

afterEach(() => vi.resetAllMocks());

describe('a record save the server refuses', () => {
	it.each([
		413, 422,
	])('%i is told apart from a failed connection, keeps the edit and recovers with the next one', async (status) => {
		const { session, drafts } = await open();
		session.editor.add({ label: 'Refused' });
		apiFetch.mockResolvedValueOnce(answer(status, { error: { code: 'invalid_record', message: 'No' } }));
		await session.autosave.flush();

		expect(session.saveRefused).toBe(true);
		expect(session.autosave.snapshot).toMatchObject({ error: true, unsaved: true, conflict: false });
		expect(session.editor.record.attributes).toHaveLength(1);
		expect(drafts.write).toHaveBeenCalled();

		session.editor.undo();
		apiFetch.mockResolvedValueOnce(answer(200, { data: { version: 5 } }));
		await session.autosave.flush();
		expect(session.saveRefused).toBe(false);
		expect(session.autosave.snapshot).toMatchObject({ error: false, unsaved: false });
		await session.autosave.flush();
		expect(apiFetch).toHaveBeenCalledTimes(3);
	});

	it('leaves a lost connection as something to retry', async () => {
		const { session } = await open();
		session.editor.add({ label: 'Offline' });
		apiFetch.mockRejectedValueOnce(new TypeError('fetch failed'));
		await session.autosave.flush();
		expect(session.saveRefused).toBe(false);
		expect(session.autosave.snapshot).toMatchObject({ error: true, unsaved: true });
	});
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { update, updateRecord, move, toggle } = vi.hoisted(() => ({
	update: vi.fn(),
	updateRecord: vi.fn(),
	move: vi.fn(),
	toggle: vi.fn(),
}));
vi.mock('#lib/server/db/desk/mutations.ts', () => ({
	updateSpreadsheetByFileId: update,
	updateRecordByFileId: updateRecord,
	moveFile: move,
	toggleFileAiContext: toggle,
	renameFile: vi.fn(),
	deleteFile: vi.fn(),
	duplicateSpreadsheetFile: vi.fn(),
}));
vi.mock('#lib/server/db/desk/queries.ts', () => ({
	getFile: vi.fn(),
	getMarkdownByFileId: vi.fn(),
	getSpreadsheetByFileId: vi.fn(),
	getRecordByFileId: vi.fn(),
}));
vi.mock('#lib/server/http/guards.ts', () => ({ guardApiUser: () => ({ user: { id: 'user' } }) }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true }) }),
	rateLimitResponse: vi.fn(),
}));

const { PUT } = await import('./+server');
const put = (body: unknown) =>
	PUT({
		params: { id: 'fil_test' },
		locals: {},
		request: new Request('https://example.test/api/desk/files/fil_test', {
			method: 'PUT',
			body: JSON.stringify(body),
		}),
	} as Parameters<typeof PUT>[0]);

beforeEach(() => vi.clearAllMocks());

describe('spreadsheet write HTTP contract', () => {
	it('requires a version before executing any mutations', async () => {
		const response = await put({ cells: {}, folderId: 'folder' });
		expect(response.status).toBe(400);
		expect(update).not.toHaveBeenCalled();
		expect(move).not.toHaveBeenCalled();
	});

	it('refuses mixed metadata operations rather than partially applying a conflicted request', async () => {
		const response = await put({ cells: {}, expectedVersion: 0, aiContext: true });
		expect(response.status).toBe(400);
		expect(update).not.toHaveBeenCalled();
		expect(toggle).not.toHaveBeenCalled();
	});

	it('returns an explicit 409 for stale versions', async () => {
		update.mockResolvedValueOnce({ status: 'conflict' });
		const response = await put({ cells: {}, expectedVersion: 2 });
		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({ error: { code: 'version_conflict' } });
		expect(update).toHaveBeenCalledExactlyOnceWith('fil_test', 'user', { cells: {}, expectedVersion: 2 });
	});

	it('accepts the persisted cell shape and rejects a key the sheet cannot address', async () => {
		update.mockResolvedValueOnce({ status: 'saved', file: { id: 'fil_test' }, version: 1 });
		const cells = { A1: { v: 8, f: '=B1' }, B1: { v: 8 }, C1: { v: 'x', t: 'text' } };
		expect((await put({ cells, expectedVersion: 0 })).status).toBe(200);
		expect(update).toHaveBeenCalledExactlyOnceWith('fil_test', 'user', { cells, expectedVersion: 0 });

		expect((await put({ cells: { total: { v: 1 } }, expectedVersion: 0 })).status).toBe(400);
		expect((await put({ cells: { A1: { f: '=B1' } }, expectedVersion: 0 })).status).toBe(400);
		expect(update).toHaveBeenCalledOnce();
	});

	it('returns the new version for the next queued save', async () => {
		update.mockResolvedValueOnce({ status: 'saved', file: { id: 'fil_test' }, version: 3 });
		const response = await put({ cells: {}, expectedVersion: 2 });
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ data: { file: { id: 'fil_test' }, version: 3 } });
	});
});

describe('record write HTTP contract', () => {
	const document = { format: 1, attributes: [], removed: [] };

	it('requires a version and refuses a record mixed with other changes, before any mutation', async () => {
		expect((await put({ document })).status).toBe(400);
		expect((await put({ document, expectedVersion: 0, aiContext: true })).status).toBe(400);
		expect((await put({ document, expectedVersion: 0, cells: {} })).status).toBe(400);
		expect(updateRecord).not.toHaveBeenCalled();
		expect(toggle).not.toHaveBeenCalled();
	});

	it('maps conflict to 409 and an invalid document to 422 with the problem paths', async () => {
		updateRecord.mockResolvedValueOnce({ status: 'conflict' });
		const stale = await put({ document, expectedVersion: 3 });
		expect(stale.status).toBe(409);
		expect(updateRecord).toHaveBeenCalledExactlyOnceWith('fil_test', 'user', {
			document,
			expectedVersion: 3,
			name: undefined,
		});

		updateRecord.mockResolvedValueOnce({
			status: 'invalid',
			problems: [{ code: 'invalid_value', path: 'attributes[0].value', message: 'Not a valid number value.' }],
		});
		const invalid = await put({ document, expectedVersion: 0 });
		expect(invalid.status).toBe(422);
		expect(await invalid.json()).toMatchObject({
			error: { code: 'invalid_record', fields: { 'attributes[0].value': 'Not a valid number value.' } },
		});
	});

	it('refuses a file name the database cannot hold, before any mutation', async () => {
		for (const name of ['a\u0000b', 'x'.repeat(201)]) {
			expect((await put({ document, expectedVersion: 0, name })).status).toBe(400);
		}
		expect(updateRecord).not.toHaveBeenCalled();
	});

	it('refuses an oversized body before parsing it', async () => {
		const response = await put({ document, expectedVersion: 0, padding: 'x'.repeat(1_200_000) });
		expect(response.status).toBe(413);
		expect(updateRecord).not.toHaveBeenCalled();
	});
});

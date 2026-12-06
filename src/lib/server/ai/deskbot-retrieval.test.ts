/**
 * The deskbot retrieval profile: its lane is the desk corpus only, a re-ingest never leaves a
 * gap, an unpin removes the copy at once, and every hit says which file it came from and
 * whether that file has moved on since it was indexed.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/db/index.ts', () => ({ db: {} }));

const mockGetMarkdown = vi.fn();
const mockGetSpreadsheet = vi.fn();
const mockListFileTimestamps = vi.fn();
const mockIsAiContext = vi.fn();
vi.mock('#lib/server/db/desk/queries.ts', () => ({
	getMarkdownByFileId: mockGetMarkdown,
	getSpreadsheetByFileId: mockGetSpreadsheet,
	isAiContextFile: mockIsAiContext,
	listFileTimestamps: mockListFileTimestamps,
}));
const mockMarkCurrent = vi.fn();
vi.mock('#lib/server/db/retrieval/mutations.ts', () => ({
	markDocumentCurrent: mockMarkCurrent,
}));
// Every removal goes through the retirement door (never a raw delete).
const mockRetire = vi.fn();
const mockGetBySourcePath = vi.fn();
const mockListOrigins = vi.fn();
vi.mock('#lib/server/db/retrieval/queries.ts', () => ({
	getDocumentBySourcePath: mockGetBySourcePath,
	listDocumentOrigins: mockListOrigins,
}));
const mockRetrieve = vi.fn();
vi.mock('#lib/server/retrieval/index.ts', async () => ({
	retrieve: mockRetrieve,
	retireDocuments: mockRetire,
	RetrievalError: (await import('#lib/server/retrieval/errors.ts')).RetrievalError,
}));
const mockIngest = vi.fn();
vi.mock('#lib/server/retrieval/ingest/index.ts', () => ({ ingestIfChanged: mockIngest }));
const mockDefer = vi.fn((_label: string, work: () => Promise<unknown>) => void work());
vi.mock('#lib/server/platform/index.ts', () => ({ deferAfterResponse: mockDefer }));

const {
	attributeDeskHits,
	followAiContextChange,
	removeDeskFileFromRetrieval,
	retrieveDeskDocs,
	syncDeskFileToRetrieval,
} = await import('./deskbot-retrieval');

const USER = 'usr_r';
const T0 = new Date('2026-09-12T08:00:00.000Z');
const T1 = new Date('2026-09-12T09:00:00.000Z');

beforeEach(() => {
	vi.clearAllMocks();
	mockRetrieve.mockResolvedValue({ chunks: [] });
	mockRetire.mockResolvedValue(['doc_old']);
	// An async function always returns a promise; the mock must too (the code chains `.catch`).
	mockIngest.mockResolvedValue(null);
});

describe('retrieveDeskDocs', () => {
	it('asks the kernel for the desk corpus only, tiers 1–2', async () => {
		await retrieveDeskDocs(USER, 'q');
		expect(mockRetrieve).toHaveBeenCalledWith('q', {
			userId: USER,
			budgetId: USER,
			tiers: [1, 2],
			maxChunks: 5,
			source: 'desk',
		});
	});
});

describe('syncDeskFileToRetrieval', () => {
	it('ingests the fresh copy before removing the previous one', async () => {
		mockGetMarkdown.mockResolvedValueOnce({ file: { name: 'Notes' }, markdown: { content: 'hello', version: 1 } });
		mockGetBySourcePath.mockResolvedValueOnce({
			id: 'doc_old',
			updatedAt: T0,
			contentHash: 'h',
			status: 'ready',
			derivationKey: 'k_old',
		});
		const order: string[] = [];
		mockIngest.mockImplementationOnce(async () => {
			order.push('ingest');
			return { documentId: 'doc_new', chunkCount: 1, entityCount: 0, durationMs: 1 };
		});
		mockRetire.mockImplementationOnce(async () => {
			order.push('retire');
			return ['doc_old'];
		});
		expect(await syncDeskFileToRetrieval(USER, 'fil_1', 'markdown')).toBe(true);
		expect(order).toEqual(['ingest', 'retire']);
		expect(mockIngest).toHaveBeenCalledWith(
			{
				title: 'Notes',
				content: 'hello',
				sourcePath: 'desk_file_fil_1',
				sourceType: 'desk',
				userId: USER,
				stillWanted: expect.any(Function),
			},
			expect.objectContaining({ id: 'doc_old', derivationKey: 'k_old' }),
		);
		// Replacement retires every other copy of the source, not only the one read before.
		expect(mockRetire).toHaveBeenCalledWith({ ownerId: USER, sourceUri: 'desk_file_fil_1', keepDocumentId: 'doc_new' });
		// The ingest asks whether the file is still pinned before it publishes.
		mockIsAiContext.mockResolvedValueOnce(false);
		const asked = mockIngest.mock.calls[0]?.[0] as { stillWanted: () => Promise<boolean> };
		expect(await asked.stillWanted()).toBe(false);
		expect(mockIsAiContext).toHaveBeenCalledWith('fil_1', USER);
	});

	// The derivation key, not updatedAt, decides: an edit that moved the timestamp but not the
	// inputs keeps its embeddings, and the copy is re-stamped so it stops reading as stale.
	it('keeps a copy whose derivation key still matches and re-stamps it', async () => {
		mockGetMarkdown.mockResolvedValueOnce({ file: { name: 'Notes' }, markdown: { content: 'hello', version: 2 } });
		mockGetBySourcePath.mockResolvedValueOnce({
			id: 'doc_old',
			updatedAt: T0,
			contentHash: 'h',
			status: 'ready',
			derivationKey: 'k',
		});
		mockIngest.mockResolvedValueOnce(null);
		expect(await syncDeskFileToRetrieval(USER, 'fil_1', 'markdown')).toBe(false);
		expect(mockRetire).not.toHaveBeenCalled();
		expect(mockMarkCurrent).toHaveBeenCalledWith('doc_old', USER);
	});

	// An errored ingest stored its key too; matching it would skip the very retry it needs.
	it('never lets an errored copy’s key skip the retry', async () => {
		mockGetMarkdown.mockResolvedValueOnce({ file: { name: 'Notes' }, markdown: { content: 'hello', version: 2 } });
		mockGetBySourcePath.mockResolvedValueOnce({ id: 'doc_err', updatedAt: T0, status: 'error', derivationKey: 'k' });
		mockIngest.mockResolvedValueOnce({ documentId: 'doc_new', chunkCount: 1, entityCount: 0, durationMs: 1 });
		expect(await syncDeskFileToRetrieval(USER, 'fil_1', 'markdown')).toBe(true);
		expect(mockIngest.mock.calls[0]?.[1]).toBeNull();
		expect(mockMarkCurrent).not.toHaveBeenCalled();
	});

	it('keeps the previous copy when the re-ingest throws', async () => {
		mockGetMarkdown.mockResolvedValueOnce({ file: { name: 'Notes' }, markdown: { content: 'hello', version: 1 } });
		mockGetBySourcePath.mockResolvedValueOnce({ id: 'doc_old', updatedAt: T0, contentHash: 'h' });
		mockIngest.mockRejectedValueOnce(new Error('embedding quota'));
		await expect(syncDeskFileToRetrieval(USER, 'fil_1', 'markdown')).rejects.toThrow('embedding quota');
		expect(mockRetire).not.toHaveBeenCalled();
	});

	// Unpinned while the copy was derived: the ingest retired its own copy instead of publishing.
	it('reports a withdrawn ingest as nothing ingested, and retires nothing else', async () => {
		const { RetrievalError } = await import('#lib/server/retrieval/errors.ts');
		mockGetMarkdown.mockResolvedValueOnce({ file: { name: 'Notes' }, markdown: { content: 'hello', version: 1 } });
		mockGetBySourcePath.mockResolvedValueOnce({ id: 'doc_old', updatedAt: T0, status: 'ready', derivationKey: 'k' });
		mockIngest.mockRejectedValueOnce(new RetrievalError('withdrawn', 'withdrawn'));
		expect(await syncDeskFileToRetrieval(USER, 'fil_1', 'markdown')).toBe(false);
		expect(mockRetire).not.toHaveBeenCalled();
	});

	it('retires every copy of a file that became empty, without ingesting', async () => {
		mockGetSpreadsheet.mockResolvedValueOnce({ file: { name: 'Empty' }, spreadsheet: { cells: {}, version: 0 } });
		mockGetBySourcePath.mockResolvedValueOnce({ id: 'doc_old', updatedAt: T0, contentHash: 'h' });
		expect(await syncDeskFileToRetrieval(USER, 'fil_2', 'spreadsheet')).toBe(false);
		expect(mockIngest).not.toHaveBeenCalled();
		expect(mockRetire).toHaveBeenCalledWith({ ownerId: USER, sourceUri: 'desk_file_fil_2' });
	});
});

describe('followAiContextChange', () => {
	it('pins ingest and unpins remove — off the response', async () => {
		followAiContextChange(USER, 'fil_1', 'markdown', false);
		expect(mockDefer).toHaveBeenCalledWith('desk-retrieval:unpin', expect.any(Function));
		await Promise.resolve();
		// Every copy of the source, including one still being ingested.
		expect(mockRetire).toHaveBeenCalledWith({ ownerId: USER, sourceUri: 'desk_file_fil_1' });

		mockGetMarkdown.mockResolvedValueOnce({ file: { name: 'Notes' }, markdown: { content: 'x', version: 1 } });
		mockGetBySourcePath.mockResolvedValueOnce(null);
		followAiContextChange(USER, 'fil_1', 'markdown', true);
		expect(mockDefer).toHaveBeenLastCalledWith('desk-retrieval:pin', expect.any(Function));
	});

	it('removing a file with no copy retires nothing', async () => {
		mockRetire.mockResolvedValueOnce([]);
		expect(await removeDeskFileFromRetrieval(USER, 'fil_none')).toBe(false);
	});
});

describe('attributeDeskHits', () => {
	it("names each hit's desk file, when it was indexed, and whether the file changed since", async () => {
		mockListOrigins.mockResolvedValueOnce([
			{ id: 'doc_a', sourceUri: 'desk_file_fil_a', updatedAt: T0 },
			{ id: 'doc_b', sourceUri: 'desk_file_fil_b', updatedAt: T1 },
		]);
		mockListFileTimestamps.mockResolvedValueOnce([
			{ id: 'fil_a', name: 'A', updatedAt: T1 },
			{ id: 'fil_b', name: 'B', updatedAt: T0 },
		]);
		const hits = await attributeDeskHits(USER, [
			{
				chunkId: 'c1',
				documentId: 'doc_a',
				documentTitle: 'A',
				content: 'x',
				score: 0.91234,
				source: 'vector',
				tier: 1,
			},
			{ chunkId: 'c2', documentId: 'doc_b', documentTitle: 'B', content: 'y', score: 0.5, source: 'bm25', tier: 1 },
		]);
		expect(hits).toEqual([
			{ fileId: 'fil_a', documentTitle: 'A', content: 'x', score: 0.912, indexedAt: T0.toISOString(), stale: true },
			{ fileId: 'fil_b', documentTitle: 'B', content: 'y', score: 0.5, indexedAt: T1.toISOString(), stale: false },
		]);
		expect(mockListFileTimestamps).toHaveBeenCalledWith(USER, ['fil_a', 'fil_b']);
	});
});

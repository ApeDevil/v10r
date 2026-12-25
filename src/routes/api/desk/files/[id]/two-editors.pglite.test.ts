import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCellRef } from '#lib/desk/formula.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { file } from '#lib/server/db/schema/desk/file.ts';
import { fileRevision } from '#lib/server/db/schema/desk/revision.ts';
import { spreadsheet } from '#lib/server/db/schema/desk/spreadsheet.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;
const statements = vi.hoisted(() => [] as string[]);
const OWNER = makeUser({ id: 'user-a' });

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb({ logger: { logQuery: (statement) => statements.push(statement) } });
	testClient = client;
	return { db };
});
vi.mock('#lib/server/ai/deskbot-retrieval.ts', () => ({ followAiContextChange: vi.fn() }));
vi.mock('#lib/server/http/guards.ts', () => ({ guardApiUser: () => ({ user: { id: 'user-a' } }) }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true }) }),
	rateLimitResponse: vi.fn(),
}));

const { GET, PUT } = await import('./+server');
const { createMarkdownFile, createSpreadsheetFile, updateMarkdownByFileId } = await import(
	'#lib/server/db/desk/mutations.ts'
);
const { db } = await import('#lib/server/db/index.ts');

let fileId: string;
let loseNextAnswer = false;
let writes = 0;

async function route(url: string, init: RequestInit = {}): Promise<Response> {
	const { signal: _, ...request } = init;
	const event = { params: { id: fileId }, locals: {}, request: new Request(`https://example.test${url}`, request) };
	const isWrite = init.method === 'PUT';
	if (isWrite) writes++;
	const response = await (isWrite
		? PUT(event as Parameters<typeof PUT>[0])
		: GET(event as unknown as Parameters<typeof GET>[0]));
	if (isWrite && loseNextAnswer) {
		loseNextAnswer = false;
		throw new TypeError('Failed to fetch');
	}
	return response;
}

async function openTab() {
	vi.resetModules();
	const { getSpreadsheetSession } = await import(
		'#lib/components/desk/panels/spreadsheet/spreadsheet-session.svelte.ts'
	);
	const session = getSpreadsheetSession(OWNER.id, fileId);
	await session.autosave.refresh();
	return session;
}

function type({ sheet }: Awaited<ReturnType<typeof openTab>>, label: string, text: string) {
	const cell = parseCellRef(label);
	if (!cell) throw new RangeError(label);
	sheet.select(cell.col, cell.row);
	sheet.startEditing();
	sheet.editValue = text;
	sheet.commitEdit();
}

async function stored() {
	const [row] = await db.select().from(spreadsheet).where(eq(spreadsheet.fileId, fileId));
	return row;
}

const revisions = () => db.select().from(fileRevision).where(eq(fileRevision.fileId, fileId));

describe('two browser tabs editing one stored sheet', () => {
	beforeAll(async () => {
		await db.insert(user).values(OWNER);
	});
	afterAll(async () => {
		await testClient?.close();
	});
	beforeEach(async () => {
		await db.delete(spreadsheet);
		await db.delete(file);
		const created = await createSpreadsheetFile(OWNER.id, 'Budget', { A10: { v: 1 }, B1: { v: 2 } });
		fileId = created.file.id;
		loseNextAnswer = false;
		writes = 0;
		const slots = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			get length() {
				return slots.size;
			},
			key: (index: number) => [...slots.keys()][index] ?? null,
			getItem: (key: string) => slots.get(key) ?? null,
			setItem: (key: string, value: string) => void slots.set(key, value),
			removeItem: (key: string) => void slots.delete(key),
		});
		vi.stubGlobal('fetch', route);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('stores one save and tells the other tab, whose cells stay in its draft', async () => {
		const [first, second] = [await openTab(), await openTab()];
		type(first, 'B1', '20');
		type(second, 'A10', '10');
		await Promise.all([first.autosave.flush(), second.autosave.flush()]);

		const [winner, loser] = first.autosave.snapshot.conflict ? [second, first] : [first, second];
		expect(winner.autosave.snapshot).toMatchObject({ conflict: false, unsaved: false });
		expect(loser.autosave.snapshot).toMatchObject({ conflict: true, unsaved: true });
		expect(await stored()).toMatchObject({ version: 1, cells: winner.autosave.draft.content });
		expect(loser.autosave.draft).toEqual({
			version: 0,
			content: loser === second ? { A10: { v: 10 }, B1: { v: 2 } } : { A10: { v: 1 }, B1: { v: 20 } },
		});
		expect(await revisions()).toHaveLength(1);
	});

	it('locks the file before reading its version, so a second save waits for the first', async () => {
		const note = await createMarkdownFile(OWNER.id, 'Note', 'text');
		const isLockedBeforeRead = (table: string) => {
			const read = statements.findIndex((statement) => statement.includes(`from "desk"."${table}"`));
			return statements.slice(0, read + 1).some((statement) => /for update$/i.test(statement));
		};

		const tab = await openTab();
		type(tab, 'B1', '20');
		statements.length = 0;
		await tab.autosave.flush();
		expect(isLockedBeforeRead('spreadsheet')).toBe(true);

		statements.length = 0;
		await updateMarkdownByFileId(note.file.id, OWNER.id, { content: 'new text', expectedVersion: 0 });
		expect(isLockedBeforeRead('markdown')).toBe(true);
	});

	it('goes on saving after an answer was lost, storing each edit once', async () => {
		const tab = await openTab();
		type(tab, 'A10', '1.5');
		type(tab, 'C1', '=SUM(A10,B1)');
		loseNextAnswer = true;
		await tab.autosave.flush();
		expect(tab.autosave.snapshot).toMatchObject({ error: true, unsaved: true });
		expect((await stored()).version).toBe(1);

		type(tab, 'D1', 'later');
		await tab.autosave.flush();
		expect(tab.autosave.snapshot).toMatchObject({ conflict: false, error: false, unsaved: false });
		expect(await stored()).toMatchObject({
			version: 2,
			cells: { A10: { v: 1.5 }, B1: { v: 2 }, C1: { v: 3.5, f: '=SUM(A10,B1)' }, D1: { v: 'later' } },
		});
		expect(await revisions()).toHaveLength(2);
		expect(writes).toBe(3);
	});
});

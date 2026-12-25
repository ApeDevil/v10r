/**
 * The approval replay against a real database: a step's mutation and its receipt commit
 * together, the plan stops at the first step that is not `ok` with the earlier steps
 * kept, a step that already has a receipt is never run again, and the deterministic
 * receipt message lands in the conversation.
 */
import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeConversation, makeUser } from '#lib/server/test/fixtures.ts';
import { conversation, message } from '../../db/schema/ai/conversation';
import { agentProposal, type ProposedTarget } from '../../db/schema/ai/proposal';
import { user } from '../../db/schema/auth/_better-auth';
import { file } from '../../db/schema/desk';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	const transaction = db.transaction.bind(db);
	db.transaction = async (...args) => {
		const result = await transaction(...args);
		events.push('committed');
		if (loseNextCommitAnswer) {
			loseNextCommitAnswer = false;
			throw new Error('connection lost');
		}
		return result;
	};
	return { db };
});

let events: string[] = [];
let loseNextCommitAnswer = false;
vi.mock('../deskbot-retrieval', () => ({
	followAiContextChange: (_userId: string, _fileId: string, _type: string, pinned: boolean) =>
		events.push(pinned ? 'search copy wanted' : 'search copy unwanted'),
}));

/** The real receipt writer, with one seam: a test can make the next call throw. */
let failNextReceipt = false;
/** Runs once, after the next step committed: before the one behind it, or before the terminal transition. */
let afterNextHeartbeat: (() => Promise<unknown>) | undefined;
vi.mock('#lib/server/db/ai/proposals.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/server/db/ai/proposals.ts')>();
	return {
		...actual,
		recordProposalStep: async (...args: Parameters<typeof actual.recordProposalStep>) => {
			if (failNextReceipt) {
				failNextReceipt = false;
				throw new Error('receipt write refused');
			}
			return actual.recordProposalStep(...args);
		},
		touchExecuting: async (id: string) => {
			await actual.touchExecuting(id);
			const work = afterNextHeartbeat;
			afterNextHeartbeat = undefined;
			await work?.();
		},
	};
});

const { executeProposal, receiptText } = await import('./execute-proposal');
const { proposalOutcome } = await import('./proposal-outcome');
const { revertProposal } = await import('./revert-proposal');
const {
	approveProposal,
	createProposal,
	getProposal,
	listProposalSteps,
	markExecuting,
	markInterruptedIfStale,
	recordProposalStep,
} = await import('#lib/server/db/ai/proposals.ts');
const { createSpreadsheetFile, toggleFileAiContext, updateSpreadsheetByFileId } = await import(
	'#lib/server/db/desk/mutations.ts'
);
const { getFile, getSpreadsheetByFileId, listFiles } = await import('#lib/server/db/desk/queries.ts');
const { readProposedTarget } = await import('../tools/proposed-target');
const { db } = await import('#lib/server/db/index.ts');

const USER = makeUser({ id: 'user-replay' });
let conversationId: string;
let messageId: string;

async function claimed(payload: Parameters<typeof createProposal>[0]['payload']) {
	const proposal = await createProposal({
		conversationId,
		messageId,
		payload,
		consentScopes: ['desk:read', 'desk:write', 'desk:create', 'desk:delete'],
	});
	await approveProposal(proposal.id, USER.id);
	const row = await markExecuting(proposal.id);
	if (!row) throw new Error('claim failed');
	return row;
}

describe('executeProposal', () => {
	beforeAll(async () => {
		await db.insert(user).values(USER);
		const conv = makeConversation({ userId: USER.id, id: crypto.randomUUID() });
		await db.insert(conversation).values(conv);
		conversationId = conv.id;
		messageId = crypto.randomUUID();
		await db.insert(message).values({ id: messageId, conversationId, role: 'assistant', content: '' });
	});
	afterAll(async () => {
		await testClient?.close();
	});

	it('runs every step, writes one receipt per step and a receipt message the model can read', async () => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, 'Budget', { A1: { v: 1 } });
		const target = await readProposedTarget(USER.id, sheet.id);
		const proposal = await claimed([
			{ toolName: 'desk_create_markdown', args: { name: 'Notes', content: '# hi' }, action: 'Create "Notes"' },
			{
				toolName: 'desk_update_cells',
				args: { file_id: sheet.id, updates: [{ cell: 'A1', value: 2 }] },
				action: 'Set A1 to 2 in "Budget"',
				target: target ?? undefined,
			},
		]);

		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.status).toBe('executed');
		expect(outcome.steps.map((s) => s.kind)).toEqual(['ok', 'ok']);
		expect(outcome.effects.map((e) => e.type)).toEqual([
			'desk:refresh_explorer',
			'desk:open_panel',
			'desk:tab_indicator',
			'desk:refresh_file',
			'desk:tab_indicator',
		]);
		expect((await getProposal(proposal.id))?.status).toBe('executed');

		const receipts = await listProposalSteps(proposal.id);
		expect(receipts.map((r) => r.stepIndex)).toEqual([0, 1]);
		expect(receipts[0]?.createdFileId).toBeTruthy();

		expect(outcome.receiptMessage?.text).toContain('Ran the approved plan (2 of 2 steps).');
		expect(outcome.receiptMessage?.text).toContain('2. Set A1 to 2 in "Budget" — done (now version 1)');
		const [saved] = await db
			.select()
			.from(message)
			.where(eq(message.id, outcome.receiptMessage?.id ?? ''));
		expect(saved).toMatchObject({ role: 'assistant', conversationId, content: outcome.receiptMessage?.text });
	});

	it('stops at the first step that is not ok and keeps what ran; a conflict is named as one', async () => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, 'Moving', { A1: { v: 1 } });
		const target = await readProposedTarget(USER.id, sheet.id);
		// The user saves between review and approval.
		await updateSpreadsheetByFileId(sheet.id, USER.id, { cells: { A1: { v: 9 } }, expectedVersion: 0 });

		const proposal = await claimed([
			{ toolName: 'desk_create_markdown', args: { name: 'Before', content: 'x' }, action: 'Create "Before"' },
			{
				toolName: 'desk_update_cells',
				args: { file_id: sheet.id, updates: [{ cell: 'B1', value: 'late' }] },
				action: 'Write B1',
				target: target ?? undefined,
			},
			{ toolName: 'desk_create_markdown', args: { name: 'Never', content: 'x' }, action: 'Create "Never"' },
		]);

		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.status).toBe('failed');
		expect(outcome.failureMessage).toBe('conflict');
		expect(outcome.steps.map((s) => s.kind)).toEqual(['ok', 'conflict']);
		const names = (await listFiles(USER.id)).items.map((f) => f.name);
		expect(names).toContain('Before');
		expect(names).not.toContain('Never');
		expect(outcome.receiptMessage?.text).toContain('stopped after 1 of 3 steps');
		expect(outcome.receiptMessage?.text).toContain('3. Create "Never" — not run');
		expect((await getProposal(proposal.id))?.failureMessage).toBe('conflict');
	});

	it('rolls a step back when its receipt cannot be written — no mutation without a receipt', async () => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, 'Guarded', { A1: { v: 1 } });
		const target = await readProposedTarget(USER.id, sheet.id);
		const proposal = await claimed([
			{
				toolName: 'desk_rename_file',
				args: { file_id: sheet.id, name: 'Renamed' },
				action: 'Rename',
				target: target ?? undefined,
			},
		]);

		failNextReceipt = true;
		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.status).toBe('failed');
		expect(outcome.steps).toEqual([]);
		expect((await getFile(sheet.id, USER.id))?.name).toBe('Guarded');
	});

	it('never runs a step that already has a receipt — a create is not minted twice', async () => {
		const proposal = await claimed([
			{ toolName: 'desk_create_markdown', args: { name: 'Once', content: 'x' }, action: 'Create "Once"' },
		]);
		// An earlier execution ran the step and died before its terminal transition.
		await recordProposalStep(db, {
			proposalId: proposal.id,
			stepIndex: 0,
			toolName: 'desk_create_markdown',
			kind: 'ok',
			output: { created: true, fileId: 'fil_earlier', name: 'Once' },
			createdFileId: 'fil_earlier',
		});

		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.status).toBe('executed');
		expect(outcome.steps).toHaveLength(1);
		const created = await db.select().from(file).where(eq(file.name, 'Once'));
		expect(created).toHaveLength(0);
	});

	it('rebuilds the outcome of a settled proposal from its receipts', async () => {
		const proposal = await claimed([
			{ toolName: 'desk_create_markdown', args: { name: 'Settled', content: 'x' }, action: 'Create "Settled"' },
		]);
		const live = await executeProposal(proposal, USER.id);
		const later = await proposalOutcome((await getProposal(proposal.id)) ?? proposal);

		expect(later.status).toBe('executed');
		expect(later.steps).toEqual(live.steps);
		expect(later.effects).toEqual(live.effects);
		expect(later.receiptMessage).toBeNull();
	});

	const cellStep = (fileId: string, cell: string, value: number, target?: ProposedTarget) => ({
		toolName: 'desk_update_cells',
		args: { file_id: fileId, updates: [{ cell, value }] },
		action: `Set ${cell}`,
		target,
	});

	it('checks a later step on the same file against what the plan itself left, and undoes them last first', async () => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, 'Plan twice', { A1: { v: 1 } });
		const target = (await readProposedTarget(USER.id, sheet.id)) ?? undefined;
		const proposal = await claimed([
			cellStep(sheet.id, 'A1', 2, target),
			{ toolName: 'desk_rename_file', args: { file_id: sheet.id, name: 'Planned' }, action: 'Rename', target },
			cellStep(sheet.id, 'A1', 3, target),
		]);

		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.steps.map((s) => s.kind)).toEqual(['ok', 'ok', 'ok']);
		const stored = await getSpreadsheetByFileId(sheet.id, USER.id);
		expect(stored?.file.name).toBe('Planned');
		expect(stored?.spreadsheet.cells.A1?.v).toBe(3);

		const undone = await revertProposal((await getProposal(proposal.id)) ?? proposal, USER.id);

		expect(undone?.revert?.steps.map((s) => s.kind)).toEqual(['ok', 'ok', 'ok']);
		const restored = await getSpreadsheetByFileId(sheet.id, USER.id);
		expect(restored?.file.name).toBe('Plan twice');
		expect(restored?.spreadsheet.cells.A1?.v).toBe(1);
	});

	it('still refuses a later step when the user saved the file between two steps of the plan', async () => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, 'Interleaved', { A1: { v: 1 } });
		const target = (await readProposedTarget(USER.id, sheet.id)) ?? undefined;
		const proposal = await claimed([cellStep(sheet.id, 'A1', 2, target), cellStep(sheet.id, 'A1', 3, target)]);
		afterNextHeartbeat = () =>
			updateSpreadsheetByFileId(sheet.id, USER.id, { cells: { A1: { v: 'mine' } }, expectedVersion: 1 });

		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.steps.map((s) => s.kind)).toEqual(['ok', 'conflict']);
		expect((await getSpreadsheetByFileId(sheet.id, USER.id))?.spreadsheet.cells.A1?.v).toBe('mine');
	});

	it('does not chain steps that were reviewed against different states of the file', async () => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, 'Two reviews', { A1: { v: 1 } });
		const older = (await readProposedTarget(USER.id, sheet.id)) ?? undefined;
		await updateSpreadsheetByFileId(sheet.id, USER.id, { cells: { A1: { v: 'mine' } }, expectedVersion: 0 });
		const newer = (await readProposedTarget(USER.id, sheet.id)) ?? undefined;
		const proposal = await claimed([cellStep(sheet.id, 'B1', 2, newer), cellStep(sheet.id, 'A1', 3, older)]);

		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.steps.map((s) => s.kind)).toEqual(['ok', 'conflict']);
		expect((await getSpreadsheetByFileId(sheet.id, USER.id))?.spreadsheet.cells.A1?.v).toBe('mine');
	});

	it('replays under the scopes frozen at proposal time and never one the plan was not granted', async () => {
		const proposal = await createProposal({
			conversationId,
			messageId,
			payload: [{ toolName: 'desk_create_markdown', args: { name: 'Ungranted', content: 'x' }, action: 'Create' }],
			consentScopes: ['desk:read'],
		});
		await approveProposal(proposal.id, USER.id);
		const row = await markExecuting(proposal.id);
		if (!row) throw new Error('claim failed');

		const outcome = await executeProposal(row, USER.id);

		expect(outcome.status).toBe('failed');
		expect(outcome.failureMessage).toContain('desk:create was not granted');
		expect((await listFiles(USER.id)).items.map((f) => f.name)).not.toContain('Ungranted');
	});

	it('writes the receipt text deterministically from the receipts', () => {
		const proposal = {
			payload: [
				{ toolName: 'desk_rename_file', args: {}, action: 'Rename "a" → "b"' },
				{ toolName: 'desk_delete_file', args: {}, action: 'Delete "c"' },
			],
		} as unknown as Parameters<typeof receiptText>[0];
		const text = receiptText(
			proposal,
			[{ stepIndex: 0, toolName: 'desk_rename_file', kind: 'failed', output: null, errorMessage: 'File not found.' }],
			'failed',
		);
		expect(text).toBe(
			[
				'The approved plan stopped after 0 of 2 steps; nothing was rolled back.',
				'1. Rename "a" → "b" — failed: File not found.',
				'2. Delete "c" — not run',
			].join('\n'),
		);
	});
	// The lease heals a stalled run to failed('interrupted'); the fence makes that terminal.
	// Without it, the stalled executor's next step would still commit behind the status.
	it('commits no further step once the run was healed to interrupted', async () => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, 'Fenced', { A1: { v: 1 } });
		const target = await readProposedTarget(USER.id, sheet.id);
		const row = await claimed([
			{
				toolName: 'desk_update_cells',
				args: { file_id: sheet.id, updates: [{ cell: 'A1', value: 2 }] },
				action: 'Set A1 to 2 in "Fenced"',
				target: target ?? undefined,
			},
		]);
		await db
			.update(agentProposal)
			.set({ status: 'failed', failureMessage: 'interrupted' })
			.where(eq(agentProposal.id, row.id));

		const outcome = await executeProposal(row, USER.id);

		expect(outcome.status).toBe('failed');
		expect(outcome.failureMessage).toBe('interrupted');
		expect(await listProposalSteps(row.id)).toEqual([]);
		expect((await getProposal(row.id))?.failureMessage).toBe('interrupted');
		// The fenced step's mutation rolled back with it.
		expect((await getSpreadsheetByFileId(sheet.id, USER.id))?.spreadsheet.cells.A1?.v).toBe(1);
	});

	it('reports the stored status when the run is healed after its last step', async () => {
		const row = await claimed([
			{ toolName: 'desk_create_markdown', args: { name: 'Slow', content: 'x' }, action: 'Create "Slow"' },
		]);
		afterNextHeartbeat = () => markInterruptedIfStale(row.id, -1_000);

		const outcome = await executeProposal(row, USER.id);

		expect(await getProposal(row.id)).toMatchObject({ status: 'failed', failureMessage: 'interrupted' });
		expect(outcome).toMatchObject({ status: 'failed', failureMessage: 'interrupted' });
		expect(outcome.steps.map((s) => s.kind)).toEqual(['ok']);
		expect(outcome.receiptMessage?.text).not.toContain('Ran the approved plan');
	});

	it('resumes after the last receipt: finished steps are skipped, the rest run once', async () => {
		const row = await claimed([
			{ toolName: 'desk_create_markdown', args: { name: 'Resumed first', content: 'x' }, action: 'Create first' },
			{ toolName: 'desk_create_markdown', args: { name: 'Resumed second', content: 'x' }, action: 'Create second' },
		]);
		await recordProposalStep(db, {
			proposalId: row.id,
			stepIndex: 0,
			toolName: 'desk_create_markdown',
			kind: 'ok',
			output: { created: true, fileId: 'fil_first', name: 'Resumed first' },
			createdFileId: 'fil_first',
		});

		expect((await executeProposal(row, USER.id)).status).toBe('executed');
		expect((await executeProposal(row, USER.id)).status).toBe('executed');

		expect(await db.select().from(file).where(eq(file.name, 'Resumed first'))).toHaveLength(0);
		expect(await db.select().from(file).where(eq(file.name, 'Resumed second'))).toHaveLength(1);
	});

	it('stays stopped at a step an earlier execution recorded as failed', async () => {
		const row = await claimed([
			{ toolName: 'desk_delete_file', args: { file_id: 'fil_gone' }, action: 'Delete it' },
			{ toolName: 'desk_create_markdown', args: { name: 'After a failure', content: 'x' }, action: 'Create after' },
		]);
		await recordProposalStep(db, {
			proposalId: row.id,
			stepIndex: 0,
			toolName: 'desk_delete_file',
			kind: 'conflict',
			output: null,
			errorMessage: 'File moved on.',
		});

		const outcome = await executeProposal(row, USER.id);

		expect(outcome).toMatchObject({ status: 'failed', failureMessage: 'conflict' });
		expect(await db.select().from(file).where(eq(file.name, 'After a failure'))).toHaveLength(0);
	});

	const approvedDeleteOfPinnedSheet = async (name: string) => {
		const { file: sheet } = await createSpreadsheetFile(USER.id, name, { A1: { v: 1 } });
		await toggleFileAiContext(sheet.id, USER.id, true);
		const target = (await readProposedTarget(USER.id, sheet.id)) ?? undefined;
		const proposal = await claimed([
			{ toolName: 'desk_delete_file', args: { file_id: sheet.id }, action: `Delete "${name}"`, target },
		]);
		events = [];
		return { sheet, proposal };
	};

	it('drops the search copy of a deleted file only once the deletion is committed', async () => {
		const { proposal } = await approvedDeleteOfPinnedSheet('Pinned');

		expect((await executeProposal(proposal, USER.id)).status).toBe('executed');

		expect(events.slice(0, 2)).toEqual(['committed', 'search copy unwanted']);
	});

	it('keeps the search copy of a file whose deletion rolled back', async () => {
		const { sheet, proposal } = await approvedDeleteOfPinnedSheet('Kept');
		failNextReceipt = true;

		expect((await executeProposal(proposal, USER.id)).status).toBe('failed');

		expect(await getFile(sheet.id, USER.id)).not.toBeNull();
		expect(events).not.toContain('search copy unwanted');
	});

	it('reports a step as done when its commit arrived but the answer to it was lost', async () => {
		const proposal = await claimed([
			{ toolName: 'desk_create_markdown', args: { name: 'Unanswered', content: 'x' }, action: 'Create first' },
			{ toolName: 'desk_create_markdown', args: { name: 'Behind it', content: 'x' }, action: 'Create second' },
		]);
		loseNextCommitAnswer = true;

		const outcome = await executeProposal(proposal, USER.id);

		expect(outcome.steps.map((s) => s.kind)).toEqual(['ok', 'ok']);
		expect(outcome.status).toBe('executed');
		expect(await db.select().from(file).where(eq(file.name, 'Unanswered'))).toHaveLength(1);
		expect(await db.select().from(file).where(eq(file.name, 'Behind it'))).toHaveLength(1);
	});
});

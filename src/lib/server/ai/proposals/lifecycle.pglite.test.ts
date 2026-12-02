/**
 * The proposal lifecycle door against a real database (PGlite): ownership reads as not-found,
 * expiry is the database's, concurrent approvals run a plan once, a denial racing an approval
 * leaves exactly one of them standing, and a revert runs once.
 */
import type { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeConversation, makeUser } from '#lib/server/test/fixtures.ts';
import { conversation, message } from '../../db/schema/ai/conversation';
import { agentProposal } from '../../db/schema/ai/proposal';
import { user } from '../../db/schema/auth/_better-auth';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { approveProposalRequest, readProposalRequest, rejectProposalRequest, revertProposalRequest } = await import(
	'./lifecycle'
);
const { createProposal, getProposal, listProposalSteps } = await import('#lib/server/db/ai/proposals.ts');
const { listFiles } = await import('#lib/server/db/desk/queries.ts');
const { db } = await import('#lib/server/db/index.ts');

const OWNER = makeUser({ id: 'user-lifecycle' });
const STRANGER = makeUser({ id: 'user-stranger', email: 'stranger@example.com' });
const actor = { userId: OWNER.id, role: 'user' as const };
let conversationId: string;
let messageId: string;

const createNote = (name: string) =>
	createProposal({
		conversationId,
		messageId,
		payload: [{ toolName: 'desk_create_markdown', args: { name, content: '# hi' }, action: `Create "${name}"` }],
		consentScopes: ['desk:read', 'desk:write', 'desk:create', 'desk:delete'],
	});

const notesNamed = async (name: string) => (await listFiles(OWNER.id)).items.filter((f) => f.name === name).length;

beforeAll(async () => {
	await db.insert(user).values([OWNER, STRANGER]);
	const conv = makeConversation({ userId: OWNER.id, id: crypto.randomUUID() });
	await db.insert(conversation).values(conv);
	conversationId = conv.id;
	messageId = crypto.randomUUID();
	await db.insert(message).values({ id: messageId, conversationId, role: 'assistant', content: '' });
});

afterAll(async () => {
	await testClient?.close();
});

describe('proposal lifecycle door', () => {
	it('a stranger is told not_found on every door, and nothing moves', async () => {
		const proposal = await createNote('Private');
		const stranger = { userId: STRANGER.id, role: 'user' as const };
		expect(await approveProposalRequest(proposal.id, stranger)).toEqual({ kind: 'refused', reason: 'not_found' });
		expect(await rejectProposalRequest(proposal.id, STRANGER.id)).toEqual({ kind: 'refused', reason: 'not_found' });
		expect(await readProposalRequest(proposal.id, STRANGER.id)).toEqual({ kind: 'refused', reason: 'not_found' });
		expect(await revertProposalRequest(proposal.id, STRANGER.id)).toEqual({ kind: 'refused', reason: 'not_found' });
		expect((await getProposal(proposal.id))?.status).toBe('pending');
	});

	it('the consent window closes on the database clock: an expired proposal is refused and healed', async () => {
		const proposal = await createNote('Late');
		await db
			.update(agentProposal)
			.set({ expiresAt: sql`now() - interval '1 second'` })
			.where(eq(agentProposal.id, proposal.id));
		expect(await approveProposalRequest(proposal.id, actor)).toEqual({ kind: 'refused', reason: 'expired' });
		expect((await getProposal(proposal.id))?.status).toBe('expired');
		expect(await notesNamed('Late')).toBe(0);
	});

	it('the window is minted by the database, not the app clock', async () => {
		const proposal = await createNote('Window');
		const [row] = await db
			.select({ seconds: sql<number>`extract(epoch from ${agentProposal.expiresAt} - ${agentProposal.createdAt})` })
			.from(agentProposal)
			.where(eq(agentProposal.id, proposal.id));
		expect(Math.round(Number(row?.seconds))).toBe(15 * 60);
	});

	it('two concurrent approvals run the plan once; the other is told it lost the race', async () => {
		const proposal = await createNote('Once');
		const answers = await Promise.all([
			approveProposalRequest(proposal.id, actor),
			approveProposalRequest(proposal.id, actor),
		]);
		expect(answers.filter((a) => a.kind === 'outcome' && a.outcome.status === 'executed').length).toBeGreaterThan(0);
		// The loser answers from the receipts, says the run is in flight, or that the state moved on.
		for (const a of answers) {
			if (a.kind === 'refused') expect(a.reason).toBe('state_changed');
		}
		expect(await listProposalSteps(proposal.id)).toHaveLength(1);
		expect(await notesNamed('Once')).toBe(1);
		// A repeat after the fact answers from what is recorded; nothing runs again.
		const again = await approveProposalRequest(proposal.id, actor);
		expect(again.kind === 'outcome' && again.outcome.status).toBe('executed');
		expect(await notesNamed('Once')).toBe(1);
	});

	it('a denial racing an approval: exactly one stands, and a denied plan never runs', async () => {
		const proposal = await createNote('Race');
		const [approved, rejected] = await Promise.all([
			approveProposalRequest(proposal.id, actor),
			rejectProposalRequest(proposal.id, OWNER.id),
		]);
		const status = (await getProposal(proposal.id))?.status;
		if (status === 'rejected') {
			expect(rejected.kind).toBe('outcome');
			expect(approved.kind).toBe('refused');
			expect(await notesNamed('Race')).toBe(0);
		} else {
			expect(status).toBe('executed');
			expect(rejected).toMatchObject({ kind: 'refused' });
			expect(await notesNamed('Race')).toBe(1);
		}
	});

	it('a denied proposal cannot be approved, and an executed one cannot be denied', async () => {
		const denied = await createNote('Denied');
		expect((await rejectProposalRequest(denied.id, OWNER.id)).kind).toBe('outcome');
		expect(await approveProposalRequest(denied.id, actor)).toEqual({
			kind: 'refused',
			reason: 'terminal',
			status: 'rejected',
		});
		const ran = await createNote('Ran');
		await approveProposalRequest(ran.id, actor);
		expect(await rejectProposalRequest(ran.id, OWNER.id)).toEqual({
			kind: 'refused',
			reason: 'terminal',
			status: 'executed',
		});
	});

	it('a revert runs once; a repeat answers from the first', async () => {
		const proposal = await createNote('Undo');
		await approveProposalRequest(proposal.id, actor);
		expect(await notesNamed('Undo')).toBe(1);
		const [first, second] = await Promise.all([
			revertProposalRequest(proposal.id, OWNER.id),
			revertProposalRequest(proposal.id, OWNER.id),
		]);
		expect([first.kind, second.kind].every((k) => k === 'outcome' || k === 'in_flight')).toBe(true);
		const settled = await getProposal(proposal.id);
		expect(settled?.revertStatus).toBe('reverted');
		expect(await notesNamed('Undo')).toBe(0);
		const repeat = await revertProposalRequest(proposal.id, OWNER.id);
		expect(repeat.kind === 'outcome' && repeat.outcome.revert?.status).toBe('reverted');
	});

	it('a pending proposal cannot be reverted', async () => {
		const proposal = await createNote('NotYet');
		expect(await revertProposalRequest(proposal.id, OWNER.id)).toEqual({
			kind: 'refused',
			reason: 'terminal',
			status: 'pending',
		});
	});
});

import type { PGlite } from '@electric-sql/pglite';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { makeConversation, makeUser } from '#lib/server/test/fixtures.ts';
import type { ProposalAnswer } from '#lib/types/ai-proposal.ts';
import type { ProposalRevertStatus, ProposalStatus } from '#lib/types/db-enums.ts';
import { conversation, message } from '../../db/schema/ai/conversation';
import { agentProposal } from '../../db/schema/ai/proposal';
import { user } from '../../db/schema/auth/_better-auth';
import { fileRevision } from '../../db/schema/desk';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const DEATHS = {
	'after approval': { statement: 'approveProposal', written: true },
	'after claim': { statement: 'markExecuting', written: true },
	'inside the step': { statement: 'recordProposalStep', written: true },
	'after the step': { statement: 'touchExecuting', written: false },
	'before the stop is recorded': { statement: 'markFailed', written: false },
	'after the run': { statement: 'markExecuted', written: true },
	'after the undo claim': { statement: 'claimRevert', written: true },
	'after the undone step': { statement: 'touchReverting', written: false },
} as const;
type Death = keyof typeof DEATHS;

const { PROCESS_DIED, processState } = vi.hoisted(() => ({
	PROCESS_DIED: 'the process died',
	processState: { dead: false, dieAt: null as { statement: string; written: boolean } | null },
}));

vi.mock('#lib/server/db/ai/proposals.ts', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	const die = () => {
		processState.dead = true;
		throw new Error(PROCESS_DIED);
	};
	return Object.fromEntries(
		Object.entries(actual).map(([name, value]) => [
			name,
			typeof value !== 'function'
				? value
				: async (...args: unknown[]) => {
						const dying = processState.dieAt?.statement === name ? processState.dieAt : null;
						if (processState.dead || (dying && !dying.written)) die();
						const result = await value(...args);
						if (dying && result) die();
						return result;
					},
		]),
	);
});

const { approveProposalRequest, readProposalRequest, rejectProposalRequest, revertProposalRequest } = await import(
	'./lifecycle'
);
const { createProposal, EXECUTION_LEASE_MS, getProposal, listProposalSteps } = await import(
	'#lib/server/db/ai/proposals.ts'
);
const { createMarkdownFile, updateMarkdownByFileId } = await import('#lib/server/db/desk/mutations.ts');
const { getMarkdownByFileId } = await import('#lib/server/db/desk/queries.ts');
const { db } = await import('#lib/server/db/index.ts');

const OWNER = makeUser({ id: 'model-owner', email: 'model-owner@test.local' });
const STRANGER = makeUser({ id: 'model-stranger', email: 'model-stranger@test.local' });
let conversationId: string;
let messageId: string;

interface Model {
	status: ProposalStatus;
	windowClosed: boolean;
	leaseLapsed: boolean;
	document: 'reviewed' | 'planned' | 'saved by the user' | 'restored';
	receipt: 'ok' | 'conflict' | null;
	revert: ProposalRevertStatus | null;
	aiWrites: 0 | 1;
	undoWrites: 0 | 1;
}

const PROPOSED: Model = {
	status: 'pending',
	windowClosed: false,
	leaseLapsed: false,
	document: 'reviewed',
	receipt: null,
	revert: null,
	aiWrites: 0,
	undoWrites: 0,
};

type Step = readonly [next: Model, answer: string];

const settleRun = (m: Model): Model => {
	if (m.status === 'pending' && m.windowClosed) return { ...m, status: 'expired' };
	if (m.status === 'executing' && m.leaseLapsed) return { ...m, status: 'failed', leaseLapsed: false };
	return m;
};
const settleUndo = (m: Model): Model =>
	m.revert === 'reverting' && m.leaseLapsed ? { ...m, revert: 'revert_failed', leaseLapsed: false } : m;

function approve(m: Model, death?: Death): Step {
	const now = settleRun(m);
	if (now.status === 'executed') return [now, 'executed'];
	if (now.status === 'executing') return [now, 'in_flight'];
	if (m.status === 'pending' && now.status === 'expired') return [now, 'expired'];
	if (now.status !== 'pending' && now.status !== 'approved') return [now, `terminal ${now.status}`];
	if (now.windowClosed) return [now, 'expired'];
	if (now.status === 'pending' && death === 'after approval') return [{ ...now, status: 'approved' }, PROCESS_DIED];
	const claimed: Model = { ...now, status: 'executing' };
	if (death === 'after claim' || death === 'inside the step') return [claimed, PROCESS_DIED];
	if (now.document !== 'reviewed') {
		const refused: Model = { ...claimed, receipt: 'conflict' };
		return death === 'before the stop is recorded'
			? [refused, PROCESS_DIED]
			: [{ ...refused, status: 'failed' }, 'failed'];
	}
	const ran: Model = { ...claimed, document: 'planned', receipt: 'ok', aiWrites: 1 };
	if (death === 'after the step') return [ran, PROCESS_DIED];
	return [{ ...ran, status: 'executed' }, death === 'after the run' ? PROCESS_DIED : 'executed'];
}

function undo(m: Model, death?: Death): Step {
	const now = settleUndo(m);
	if (now.revert === 'reverting') return [now, 'in_flight'];
	if (now.revert !== null) return [now, now.status];
	if (now.status !== 'executed' && now.status !== 'failed') return [now, `terminal ${now.status}`];
	if (now.receipt !== 'ok') return [now, 'revert_unavailable'];
	const claimed: Model = { ...now, revert: 'reverting' };
	if (death === 'after the undo claim') return [claimed, PROCESS_DIED];
	const restorable = now.document === 'planned';
	const undone: Model = restorable ? { ...claimed, document: 'restored', undoWrites: 1 } : claimed;
	if (death === 'after the undone step') return [undone, PROCESS_DIED];
	return [{ ...undone, revert: restorable ? 'reverted' : 'revert_failed' }, now.status];
}

interface Subject {
	proposalId: string;
	fileId: string;
	userSaves: number;
}

interface Action {
	model: (m: Model) => Step;
	run: (s: Subject) => Promise<string>;
}

const said = (answer: ProposalAnswer): string => {
	if (answer.kind === 'outcome') return answer.outcome.status;
	if (answer.kind === 'in_flight') return 'in_flight';
	return answer.reason === 'terminal' ? `terminal ${answer.status}` : answer.reason;
};

async function untilDeath(death: Death | undefined, request: () => Promise<ProposalAnswer>): Promise<string> {
	processState.dieAt = death ? DEATHS[death] : null;
	try {
		return said(await request());
	} catch (err) {
		if (err instanceof Error && err.message === PROCESS_DIED) return PROCESS_DIED;
		throw err;
	} finally {
		processState.dieAt = null;
		processState.dead = false;
	}
}

const approving = (death?: Death): Action => ({
	model: (m) => approve(m, death),
	run: (s) => untilDeath(death, () => approveProposalRequest(s.proposalId, { userId: OWNER.id, role: 'user' })),
});
const undoing = (death?: Death): Action => ({
	model: (m) => undo(m, death),
	run: (s) => untilDeath(death, () => revertProposalRequest(s.proposalId, OWNER.id)),
});
const byStranger = (request: (proposalId: string) => Promise<ProposalAnswer>): Action => ({
	model: (m) => [m, 'not_found'],
	run: async (s) => said(await request(s.proposalId)),
});

const ACTIONS: Record<string, Action> = {
	approve: approving(),
	'approve, dying after approval': approving('after approval'),
	'approve, dying after claim': approving('after claim'),
	'approve, dying inside the step': approving('inside the step'),
	'approve, dying after the step': approving('after the step'),
	'approve, dying before the stop is recorded': approving('before the stop is recorded'),
	'approve, dying after the run': approving('after the run'),
	undo: undoing(),
	'undo, dying after the claim': undoing('after the undo claim'),
	'undo, dying after the step': undoing('after the undone step'),
	deny: {
		model: (m) => (m.status === 'pending' ? [{ ...m, status: 'rejected' }, 'rejected'] : [m, `terminal ${m.status}`]),
		run: async (s) => said(await rejectProposalRequest(s.proposalId, OWNER.id)),
	},
	read: {
		model: (m) => [settleUndo(settleRun(m)), settleRun(m).status],
		run: async (s) => said(await readProposalRequest(s.proposalId, OWNER.id)),
	},
	'stranger approves': byStranger((id) => approveProposalRequest(id, { userId: STRANGER.id, role: 'user' })),
	'stranger denies': byStranger((id) => rejectProposalRequest(id, STRANGER.id)),
	'stranger reads': byStranger((id) => readProposalRequest(id, STRANGER.id)),
	'stranger undoes': byStranger((id) => revertProposalRequest(id, STRANGER.id)),
	'consent window closes': {
		model: (m) => [{ ...m, windowClosed: true }, ''],
		run: async (s) => {
			await db
				.update(agentProposal)
				.set({ expiresAt: sql`now() - interval '1 second'` })
				.where(eq(agentProposal.id, s.proposalId));
			return '';
		},
	},
	'lease lapses': {
		model: (m) => [{ ...m, leaseLapsed: m.status === 'executing' || m.revert === 'reverting' }, ''],
		run: async (s) => {
			await db
				.update(agentProposal)
				.set({ updatedAt: sql`now() - make_interval(secs => ${EXECUTION_LEASE_MS / 1000 + 1})` })
				.where(eq(agentProposal.id, s.proposalId));
			return '';
		},
	},
	'user saves the document': {
		model: (m) => [{ ...m, document: 'saved by the user' }, ''],
		run: async (s) => {
			const current = await getMarkdownByFileId(s.fileId, OWNER.id);
			await updateMarkdownByFileId(s.fileId, OWNER.id, {
				content: 'saved by the user',
				expectedVersion: current?.markdown.version ?? -1,
			});
			s.userSaves++;
			return '';
		},
	},
};

async function propose(): Promise<Subject> {
	const { file } = await createMarkdownFile(OWNER.id, 'Doc', 'reviewed');
	const proposal = await createProposal({
		conversationId,
		messageId,
		consentScopes: ['desk:write'],
		payload: [
			{
				toolName: 'desk_update_markdown',
				args: { file_id: file.id, content: 'planned' },
				action: 'Rewrite "Doc"',
				target: {
					fileId: file.id,
					fileType: 'markdown',
					name: 'Doc',
					version: 0,
					updatedAt: file.updatedAt.toISOString(),
				},
			},
		],
	});
	return { proposalId: proposal.id, fileId: file.id, userSaves: 0 };
}

const revisionsBy = (fileId: string, source: 'ai' | 'user') =>
	db.$count(fileRevision, and(eq(fileRevision.fileId, fileId), eq(fileRevision.source, source)));

async function expectStored(subject: Subject, model: Model, trail: string) {
	const row = await getProposal(subject.proposalId);
	const [step] = await listProposalSteps(subject.proposalId);
	const doc = await getMarkdownByFileId(subject.fileId, OWNER.id);
	const wasApproved = !['pending', 'rejected', 'expired'].includes(model.status);
	expect(
		{
			status: row?.status,
			approvedBy: row?.approvedBy,
			revert: row?.revertStatus,
			revertedBy: row?.revertedBy,
			receipt: step?.kind ?? null,
			content: doc?.markdown.content,
			aiWrites: await revisionsBy(subject.fileId, 'ai'),
			undoWrites: (await revisionsBy(subject.fileId, 'user')) - subject.userSaves,
		},
		trail,
	).toEqual({
		status: model.status,
		approvedBy: wasApproved ? OWNER.id : null,
		revert: model.revert,
		revertedBy: model.revert ? OWNER.id : null,
		receipt: model.receipt,
		content: model.document === 'restored' ? 'reviewed' : model.document,
		aiWrites: model.aiWrites,
		undoWrites: model.undoWrites,
	});
}

beforeAll(async () => {
	await db.insert(user).values([OWNER, STRANGER]);
	const conv = makeConversation({ userId: OWNER.id, id: crypto.randomUUID() });
	await db.insert(conversation).values(conv);
	conversationId = conv.id;
	messageId = crypto.randomUUID();
	await db.insert(message).values({ id: messageId, conversationId, role: 'assistant', content: '' });
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(async () => {
	vi.restoreAllMocks();
	await testClient?.close();
});

const windowMatters = (m: Model) => m.status === 'pending' || m.status === 'approved';
const keyOf = (m: Model) => JSON.stringify({ ...m, windowClosed: windowMatters(m) && m.windowClosed });

async function reach(path: readonly string[]): Promise<{ subject: Subject; model: Model }> {
	const subject = await propose();
	let model = PROPOSED;
	for (const name of path) {
		const action = ACTIONS[name] as Action;
		await action.run(subject);
		[model] = action.model(model);
	}
	return { subject, model };
}

it('every decision in every reachable state has the modelled effect: at most one write, only the owner’s', async () => {
	const paths = new Map<string, readonly string[]>([[keyOf(PROPOSED), []]]);

	async function check(at: { subject: Subject; model: Model }, path: readonly string[], name: string) {
		const action = ACTIONS[name] as Action;
		const trail = [...path, name].join(' → ');
		const [next, answer] = action.model(at.model);
		expect(await action.run(at.subject), trail).toBe(answer);
		await expectStored(at.subject, next, trail);
		at.model = next;
		if (!paths.has(keyOf(next))) paths.set(keyOf(next), [...path, name]);
	}

	for (const [key, path] of paths) {
		const names = Object.keys(ACTIONS);
		const model: Model = JSON.parse(key);
		const stays = names.filter((name) => keyOf((ACTIONS[name] as Action).model(model)[0]) === key);
		const resting = await reach(path);
		for (const name of stays) await check(resting, path, name);
		for (const name of names.filter((n) => !stays.includes(n))) await check(await reach(path), path, name);
	}

	const states = [...paths.keys()].map((key): Model => JSON.parse(key));
	expect(states.length).toBeGreaterThan(50);
	expect(new Set(states.map((m) => m.status)).size).toBe(7);
	for (const m of states) {
		if (['pending', 'approved', 'rejected', 'expired'].includes(m.status)) expect(m.aiWrites, keyOf(m)).toBe(0);
		if (m.undoWrites) expect(m.aiWrites, keyOf(m)).toBe(1);
	}
}, 120_000);

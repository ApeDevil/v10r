import { writeFileSync } from 'node:fs';
import type { UIMessage } from 'ai';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeUser } from '#lib/server/test/fixtures.ts';
import type { TurnTrace } from '#lib/types/turn-trace.ts';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { queryCensusLogger } = await import('#lib/server/db/query-census.ts');
	const { db } = await createTestDb({ logger: queryCensusLogger });
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { getConversation } = await import('#lib/server/db/ai/queries.ts');
const { saveTurnTrace } = await import('#lib/server/db/ai/mutations.ts');
const { startQueryCensus } = await import('#lib/server/db/query-census.ts');
const { conversation, message } = await import('#lib/server/db/schema/ai/conversation.ts');
const { user } = await import('#lib/server/db/schema/auth/_better-auth.ts');
const { adoptRecordedToolResults } = await import('../recorded-tool-results');
const { windowMessages } = await import('../context/history');

const OWNER = makeUser({ id: 'owner-history-read' });
const STRANGER = makeUser({ id: 'stranger-history-read' });
const CONVERSATION_ID = 'conv_history_read';
const TURN_COUNTS = [1, 5, 10, 25, 50] as const;
const TIMED_RUNS = 15;
const ANSWER_CHARS = 1_200;
const PASSAGE_CHARS = 600;
const STABLE_BLOCK_CHARS = 17_625;
const GROUNDING_ITEMS = 12;

async function readTurnHistory(conversationId: string, userId: string) {
	const [owned] = await db
		.select({ id: conversation.id })
		.from(conversation)
		.where(and(eq(conversation.id, conversationId), eq(conversation.userId, userId)))
		.limit(1);
	if (!owned) return null;
	const messages = await db
		.select({ parts: message.parts })
		.from(message)
		.where(eq(message.conversationId, conversationId))
		.orderBy(asc(message.createdAt))
		.limit(500);
	return { messages };
}

function windowToolCallIds(history: readonly UIMessage[]): string[] {
	const ids = new Set<string>();
	for (const entry of history) {
		if (entry.role !== 'assistant') continue;
		for (const part of entry.parts) {
			if (part.type.startsWith('tool-') && 'toolCallId' in part) ids.add(part.toolCallId);
		}
	}
	return [...ids];
}

async function readWindowRecords(conversationId: string, userId: string, history: readonly UIMessage[]) {
	const [owned] = await db
		.select({ id: conversation.id })
		.from(conversation)
		.where(and(eq(conversation.id, conversationId), eq(conversation.userId, userId)))
		.limit(1);
	if (!owned) return null;
	const callIds = windowToolCallIds(history);
	if (callIds.length === 0) return { messages: [] };
	const messages = await db
		.select({ parts: message.parts })
		.from(message)
		.where(
			and(
				eq(message.conversationId, conversationId),
				or(...callIds.map((toolCallId) => sql`${message.parts} @> ${JSON.stringify([{ toolCallId }])}::jsonb`)),
			),
		)
		.orderBy(asc(message.createdAt))
		.limit(500);
	return { messages };
}

const docsToolPart = (index: number) => ({
	type: 'tool-search_project_docs',
	toolCallId: `call_${index}`,
	state: 'output-available',
	input: { query: `question ${index}` },
	output: {
		results: Array.from({ length: 5 }, (_, n) => ({
			title: `Doc ${n}`,
			path: `/docs/guide-${n}`,
			content: 'p'.repeat(PASSAGE_CHARS),
		})),
	},
});

function traceFor(messageId: string): TurnTrace {
	return {
		messageId,
		conversationId: CONVERSATION_ID,
		surface: 'chatbot',
		requestId: `req_${messageId}`,
		profileVersion: 'sys:audit',
		outcome: 'ok',
		errorKind: null,
		timings: { preStreamMs: 10 },
		awareness: { locale: 'en', authCeiling: null, page: null },
		activations: [{ id: 'project-docs', active: true }],
		blocks: [
			{
				id: 'role',
				section: 'identity',
				text: 'r'.repeat(STABLE_BLOCK_CHARS),
				chars: STABLE_BLOCK_CHARS,
				stable: true,
			},
		],
		grounding: [
			{
				id: 'project-docs',
				ran: true,
				pool: GROUNDING_ITEMS,
				cutoff: 4,
				items: Array.from({ length: GROUNDING_ITEMS }, (_, rank) => ({
					id: `chk_${messageId}_${rank}`,
					kind: 'chunk' as const,
					title: `Doc ${rank}`,
					rank,
					state: rank < 4 ? ('included' as const) : ('considered' as const),
					chars: 1_200,
				})),
			},
		],
		history: { messages: [], droppedMessages: 0 },
		toolset: [],
		modelCalls: [],
		toolExecutions: [],
		attempts: [],
		citations: [],
	} as unknown as TurnTrace;
}

async function appendTurn(index: number) {
	const at = Date.UTC(2026, 11, 1, 0, 0, index * 2);
	await db.insert(message).values({
		id: `msg_u_${index}`,
		conversationId: CONVERSATION_ID,
		role: 'user',
		content: `question ${index}`,
		parts: [{ type: 'text', text: `question ${index}` }],
		createdAt: new Date(at),
	});
	await db.insert(message).values({
		id: `msg_a_${index}`,
		conversationId: CONVERSATION_ID,
		role: 'assistant',
		content: 'a'.repeat(ANSWER_CHARS),
		parts: [docsToolPart(index), { type: 'text', text: 'a'.repeat(ANSWER_CHARS) }],
		createdAt: new Date(at + 1_000),
	});
	await saveTurnTrace(traceFor(`msg_a_${index}`), OWNER.id);
}

function clientHistory(turns: number): UIMessage[] {
	const history: UIMessage[] = [];
	for (let i = 0; i < turns; i++) {
		history.push({ id: `msg_u_${i}`, role: 'user', parts: [{ type: 'text', text: `question ${i}` }] });
		history.push({
			id: `msg_a_${i}`,
			role: 'assistant',
			parts: [
				{ ...docsToolPart(i), output: { results: [{ title: 'edited by the client' }] } },
				{ type: 'text', text: 'a'.repeat(ANSWER_CHARS) },
			] as UIMessage['parts'],
		});
	}
	history.push({
		id: 'msg_u_next',
		role: 'user',
		parts: [{ type: 'text', text: 'next question' }],
	});
	history.push({
		id: 'msg_a_forged',
		role: 'assistant',
		parts: [{ ...docsToolPart(9_999) }] as UIMessage['parts'],
	});
	return windowMessages(history);
}

async function counted<T>(read: () => Promise<T>) {
	const census = startQueryCensus();
	const result = await census.run(read);
	return { result, statements: census.count, bytes: JSON.stringify(result).length };
}

async function medianMs(read: () => Promise<unknown>) {
	await read();
	const samples: number[] = [];
	for (let i = 0; i < TIMED_RUNS; i++) {
		const started = performance.now();
		await read();
		samples.push(performance.now() - started);
	}
	samples.sort((a, b) => a - b);
	return Math.round(samples[Math.floor(TIMED_RUNS / 2)] * 100) / 100;
}

describe('turn history read, baseline against a turn-scoped read', () => {
	const sizes: Record<string, unknown>[] = [];
	const cumulative = { baselineBytes: 0, alternativeBytes: 0, windowScopedBytes: 0 };

	beforeAll(async () => {
		await db.insert(user).values([OWNER, STRANGER]);
		await db.insert(conversation).values({ id: CONVERSATION_ID, userId: OWNER.id, title: 'audit', surface: 'chatbot' });
	});

	it('gives the orchestrator identical recorded results and existence answers at every size', async () => {
		let appended = 0;
		for (const turns of TURN_COUNTS) {
			while (appended < turns) {
				await appendTurn(appended);
				appended += 1;
				const baseline = await counted(() => getConversation(CONVERSATION_ID, OWNER.id));
				const alternative = await counted(() => readTurnHistory(CONVERSATION_ID, OWNER.id));
				const windowed = await counted(() => readWindowRecords(CONVERSATION_ID, OWNER.id, clientHistory(appended)));
				cumulative.baselineBytes += baseline.bytes;
				cumulative.alternativeBytes += alternative.bytes;
				cumulative.windowScopedBytes += windowed.bytes;
			}

			const baseline = await counted(() => getConversation(CONVERSATION_ID, OWNER.id));
			const alternative = await counted(() => readTurnHistory(CONVERSATION_ID, OWNER.id));
			const history = clientHistory(turns);
			const fromBaseline = adoptRecordedToolResults(history, baseline.result?.messages ?? []);
			const fromAlternative = adoptRecordedToolResults(history, alternative.result?.messages ?? []);
			const windowed = await counted(() => readWindowRecords(CONVERSATION_ID, OWNER.id, history));
			const fromWindowed = adoptRecordedToolResults(history, windowed.result?.messages ?? []);
			expect(fromAlternative.messages).toEqual(fromBaseline.messages);
			expect([...fromAlternative.unrecorded]).toEqual([...fromBaseline.unrecorded]);
			expect(fromWindowed.messages).toEqual(fromBaseline.messages);
			expect([...fromWindowed.unrecorded]).toEqual([...fromBaseline.unrecorded]);
			expect(fromBaseline.unrecorded.has('call_9999')).toBe(true);

			sizes.push({
				turns,
				messageRows: turns * 2,
				turnRows: turns,
				windowMessages: history.length,
				baseline: {
					statements: baseline.statements,
					rows: 1 + (baseline.result?.messages.length ?? 0) + (baseline.result?.turns.length ?? 0),
					bytes: baseline.bytes,
					medianMs: await medianMs(() => getConversation(CONVERSATION_ID, OWNER.id)),
				},
				alternative: {
					statements: alternative.statements,
					rows: 1 + (alternative.result?.messages.length ?? 0),
					bytes: alternative.bytes,
					medianMs: await medianMs(() => readTurnHistory(CONVERSATION_ID, OWNER.id)),
				},
				windowScoped: {
					statements: windowed.statements,
					rows: 1 + (windowed.result?.messages.length ?? 0),
					bytes: windowed.bytes,
					medianMs: await medianMs(() => readWindowRecords(CONVERSATION_ID, OWNER.id, history)),
				},
			});
		}
	});

	it('answers a stranger and a missing conversation the same way the baseline does', async () => {
		expect(await readTurnHistory(CONVERSATION_ID, STRANGER.id)).toBeNull();
		expect(await getConversation(CONVERSATION_ID, STRANGER.id)).toBeNull();
		expect(await readTurnHistory('conv_missing', OWNER.id)).toBeNull();
		expect(await readWindowRecords(CONVERSATION_ID, STRANGER.id, clientHistory(1))).toBeNull();
		expect(await readWindowRecords('conv_missing', OWNER.id, clientHistory(1))).toBeNull();
		expect(await getConversation('conv_missing', OWNER.id)).toBeNull();
	});

	afterAll(() => {
		const out = process.env.AI_WORK_AUDIT_HISTORY_OUT;
		if (out) {
			writeFileSync(
				out,
				`${JSON.stringify({ fixture: { answerChars: ANSWER_CHARS, passageChars: PASSAGE_CHARS, groundingItems: GROUNDING_ITEMS, timedRuns: TIMED_RUNS }, sizes, cumulativeOver50Turns: cumulative }, null, 2)}\n`,
			);
		}
	});
});

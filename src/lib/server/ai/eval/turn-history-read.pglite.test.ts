import { writeFileSync } from 'node:fs';
import type { UIMessage } from 'ai';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeUser } from '#lib/server/test/fixtures.ts';
import type { TurnTrace } from '#lib/types/turn-trace.ts';

const lastStatement = vi.hoisted(() => ({ query: '', params: [] as unknown[] }));

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { queryCensusLogger } = await import('#lib/server/db/query-census.ts');
	const { db, client } = await createTestDb({
		logger: {
			logQuery(query, params) {
				lastStatement.query = query;
				lastStatement.params = params;
				queryCensusLogger.logQuery(query, params);
			},
		},
	});
	return { db, client };
});

const { db, client } = (await import('#lib/server/db/index.ts')) as unknown as {
	db: typeof import('#lib/server/db/index.ts').db;
	client: import('@electric-sql/pglite').PGlite;
};
const { getConversation } = await import('#lib/server/db/ai/queries.ts');
const { saveTurnTrace } = await import('#lib/server/db/ai/mutations.ts');
const { startQueryCensus } = await import('#lib/server/db/query-census.ts');
const { conversation, message } = await import('#lib/server/db/schema/ai/conversation.ts');
const { user } = await import('#lib/server/db/schema/auth/_better-auth.ts');
const { adoptRecordedToolResults } = await import('../recorded-tool-results');
const { readRecordedToolRows, RECORDED_LOOKUP_LIMIT } = await import('../recorded-tool-rows');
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

type PlanNode = {
	'Node Type': string;
	'Relation Name'?: string;
	'Index Name'?: string;
	'Actual Rows'?: number;
	'Rows Removed by Filter'?: number;
	'Rows Removed by Join Filter'?: number;
	Plans?: PlanNode[];
};

function planShape(node: PlanNode): string[] {
	const removed = (node['Rows Removed by Filter'] ?? 0) + (node['Rows Removed by Join Filter'] ?? 0);
	const here = [
		node['Node Type'],
		node['Index Name'] ?? node['Relation Name'],
		`rows=${node['Actual Rows']}`,
		removed ? `removed=${removed}` : '',
	]
		.filter(Boolean)
		.join(' ');
	return [here, ...(node.Plans ?? []).flatMap(planShape)];
}

async function planOf(read: () => Promise<unknown>) {
	await read();
	const { query, params } = lastStatement;
	const result = await client.query<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(
		`EXPLAIN (ANALYZE, FORMAT JSON) ${query}`,
		params,
	);
	return planShape(result.rows[0]['QUERY PLAN'][0].Plan);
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
				const windowed = await counted(() => readRecordedToolRows(CONVERSATION_ID, OWNER.id, clientHistory(appended)));
				cumulative.baselineBytes += baseline.bytes;
				cumulative.alternativeBytes += alternative.bytes;
				cumulative.windowScopedBytes += windowed.bytes;
			}

			const baseline = await counted(() => getConversation(CONVERSATION_ID, OWNER.id));
			const alternative = await counted(() => readTurnHistory(CONVERSATION_ID, OWNER.id));
			const history = clientHistory(turns);
			const fromBaseline = adoptRecordedToolResults(history, baseline.result?.messages ?? []);
			const fromAlternative = adoptRecordedToolResults(history, alternative.result?.messages ?? []);
			const windowed = await counted(() => readRecordedToolRows(CONVERSATION_ID, OWNER.id, history));
			const windowPlan = await planOf(() => readRecordedToolRows(CONVERSATION_ID, OWNER.id, history));
			const baselinePlan = await planOf(() => readTurnHistory(CONVERSATION_ID, OWNER.id));
			const fromWindowed = adoptRecordedToolResults(history, windowed.result ?? []);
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
					rows: Math.max(1, windowed.result?.length ?? 0),
					bytes: windowed.bytes,
					medianMs: await medianMs(() => readRecordedToolRows(CONVERSATION_ID, OWNER.id, history)),
					plan: windowPlan,
				},
				baselineMessagePlan: baselinePlan,
			});
		}
	});

	it('keeps the window read bounded on long multi-step turns', async () => {
		const LONG = 'conv_history_long';
		const STEPS = 5;
		await db.insert(conversation).values({ id: LONG, userId: OWNER.id, title: 'long', surface: 'deskbot' });
		const history: UIMessage[] = [];
		for (let i = 0; i < 50; i++) {
			const parts = Array.from({ length: STEPS }, (_, step) => ({
				...docsToolPart(i * STEPS + step),
				toolCallId: `long_${i}_${step}`,
			}));
			await db.insert(message).values([
				{
					id: `long_u_${i}`,
					conversationId: LONG,
					role: 'user',
					content: 'q',
					parts: null,
					createdAt: new Date(Date.UTC(2026, 11, 3, 0, i, 0)),
				},
				{
					id: `long_a_${i}`,
					conversationId: LONG,
					role: 'assistant',
					content: 'a'.repeat(ANSWER_CHARS),
					parts: [...parts, { type: 'text', text: 'a'.repeat(ANSWER_CHARS) }],
					createdAt: new Date(Date.UTC(2026, 11, 3, 0, i, 1)),
				},
			]);
			history.push({ id: `long_u_${i}`, role: 'user', parts: [{ type: 'text', text: 'q' }] });
			history.push({ id: `long_a_${i}`, role: 'assistant', parts: parts as UIMessage['parts'] });
		}
		const window = windowMessages(history);
		const baseline = await counted(() => getConversation(LONG, OWNER.id));
		const windowed = await counted(() => readRecordedToolRows(LONG, OWNER.id, window));
		const fromBaseline = adoptRecordedToolResults(window, baseline.result?.messages ?? []);
		const fromWindowed = adoptRecordedToolResults(window, windowed.result ?? []);
		expect(fromWindowed.messages).toEqual(fromBaseline.messages);
		expect(fromWindowed.unrecorded.size).toBe(0);
		sizes.push({
			turns: 50,
			fixture: `long: ${STEPS} tool parts per answer`,
			baseline: {
				statements: baseline.statements,
				bytes: baseline.bytes,
				medianMs: await medianMs(() => getConversation(LONG, OWNER.id)),
			},
			windowScoped: {
				statements: windowed.statements,
				rows: windowed.result?.length ?? 0,
				bytes: windowed.bytes,
				medianMs: await medianMs(() => readRecordedToolRows(LONG, OWNER.id, window)),
				plan: await planOf(() => readRecordedToolRows(LONG, OWNER.id, window)),
			},
		});
	});

	it('answers a stranger and a missing conversation the same way the baseline does', async () => {
		expect(await readTurnHistory(CONVERSATION_ID, STRANGER.id)).toBeNull();
		expect(await getConversation(CONVERSATION_ID, STRANGER.id)).toBeNull();
		expect(await readTurnHistory('conv_missing', OWNER.id)).toBeNull();
		expect(await readRecordedToolRows(CONVERSATION_ID, STRANGER.id, clientHistory(1))).toBeNull();
		expect(await readRecordedToolRows('conv_missing', OWNER.id, clientHistory(1))).toBeNull();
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

describe('window-scoped recorded rows, adversarial and legacy threads', () => {
	const THREAD = 'conv_recorded_edges';
	const OTHER = 'conv_recorded_stranger';
	const at = (second: number) => new Date(Date.UTC(2026, 11, 2, 0, 0, second));
	const settled = (toolCallId: string, output: unknown, type = 'tool-search_project_docs') => ({
		type,
		toolCallId,
		state: 'output-available',
		input: { query: toolCallId },
		output,
	});
	const assistantWith = (id: string, parts: unknown[]): UIMessage =>
		({ id, role: 'assistant', parts }) as unknown as UIMessage;
	const ask: UIMessage = { id: 'u', role: 'user', parts: [{ type: 'text', text: 'q' }] };

	async function bothReads(history: UIMessage[], userId = OWNER.id, conversationId = THREAD) {
		const baseline = await getConversation(conversationId, userId);
		const windowed = await readRecordedToolRows(conversationId, userId, history);
		expect(windowed === null).toBe(baseline === null);
		const fromBaseline = adoptRecordedToolResults(history, baseline?.messages ?? []);
		const fromWindowed = adoptRecordedToolResults(history, windowed ?? []);
		expect(fromWindowed.messages).toEqual(fromBaseline.messages);
		expect([...fromWindowed.unrecorded].sort()).toEqual([...fromBaseline.unrecorded].sort());
		return fromWindowed;
	}

	beforeAll(async () => {
		await db.insert(conversation).values([
			{ id: THREAD, userId: OWNER.id, title: 'edges', surface: 'deskbot' },
			{ id: OTHER, userId: STRANGER.id, title: 'theirs', surface: 'chatbot' },
		]);
		await db.insert(message).values([
			{ id: 'e_u1', conversationId: THREAD, role: 'user', content: 'q', parts: null, createdAt: at(1) },
			{
				id: 'e_legacy',
				conversationId: THREAD,
				role: 'assistant',
				content: 'old answer',
				parts: null,
				createdAt: at(2),
			},
			{ id: 'e_tool_role', conversationId: THREAD, role: 'tool', content: 'raw', parts: null, createdAt: at(3) },
			{
				id: 'e_a1',
				conversationId: THREAD,
				role: 'assistant',
				content: 'a',
				parts: [
					settled('call_recorded', { results: ['server copy'] }),
					settled('call_"quoted"\\', { results: ['escaped id'] }),
					{ type: 'tool-desk_open_file', toolCallId: 'call_client', state: 'output-available', output: { ok: true } },
					{ type: 'text', text: 'a' },
				],
				createdAt: at(4),
			},
			{
				id: 'e_a2',
				conversationId: THREAD,
				role: 'assistant',
				content: 'b',
				parts: [settled('call_recorded', { results: ['later server copy'] })],
				createdAt: at(5),
			},
			{
				id: 'e_a3',
				conversationId: THREAD,
				role: 'assistant',
				content: 'c',
				parts: [
					{ ...settled('call_error', null), state: 'output-error', errorText: 'server failed', output: undefined },
				],
				createdAt: at(6),
			},
			{
				id: 's_a1',
				conversationId: OTHER,
				role: 'assistant',
				content: 'theirs',
				parts: [settled('call_strangers', { results: ['stranger copy'] })],
				createdAt: at(7),
			},
		]);
	});

	it('adopts the server copy of an edited result, the later row on a repeated id, and an id that needs escaping', async () => {
		const history = [
			ask,
			assistantWith('client-side-id', [
				settled('call_recorded', { results: ['edited by the client'] }),
				settled('call_"quoted"\\', { results: ['edited'] }),
				settled('call_error', { results: ['client claims success'] }),
			]),
		];
		const adopted = await bothReads(history);
		const parts = adopted.messages[1].parts as unknown as Record<string, unknown>[];
		expect(parts[0].output).toEqual({ results: ['later server copy'] });
		expect(parts[1].output).toEqual({ results: ['escaped id'] });
		expect(parts[2]).toMatchObject({ state: 'output-error', errorText: 'server failed' });
		expect(adopted.unrecorded.size).toBe(0);
	});

	it('leaves forged, cross-tenant and type-swapped ids unrecorded', async () => {
		const history = [
			ask,
			assistantWith('a', [
				settled('call_forged', { results: ['invented'] }),
				settled('call_strangers', { results: ['stolen'] }),
				settled('call_recorded', { results: ['typed as another tool'] }, 'tool-search_catalog'),
			]),
		];
		const adopted = await bothReads(history);
		expect([...adopted.unrecorded].sort()).toEqual(['call_forged', 'call_recorded', 'call_strangers']);
		const strangerView = await readRecordedToolRows(OTHER, OWNER.id, history);
		expect(strangerView).toBeNull();
	});

	it('answers a window with no server tool part, a client action result and a legacy row like the baseline', async () => {
		await bothReads([ask]);
		await bothReads([ask, assistantWith('a', [{ type: 'text', text: 'plain' }])]);
		await bothReads([
			ask,
			assistantWith('a', [
				{ type: 'tool-desk_open_file', toolCallId: 'call_client', state: 'output-available', output: { ok: false } },
			]),
		]);
		expect(await readRecordedToolRows(THREAD, OWNER.id, [ask])).toEqual([]);
	});

	it('reads ids past the lookup limit as unrecorded instead of matching them', async () => {
		const flood = Array.from({ length: RECORDED_LOOKUP_LIMIT + 1 }, (_, n) => settled(`call_flood_${n}`, {}));
		const history = [ask, assistantWith('a', [settled('call_recorded', {}), ...flood])];
		const rows = await readRecordedToolRows(THREAD, OWNER.id, history);
		const adopted = adoptRecordedToolResults(history, rows ?? []);
		expect(adopted.unrecorded.has('call_recorded')).toBe(true);
		expect(adopted.unrecorded.size).toBe(RECORDED_LOOKUP_LIMIT + 2);
	});

	it('answers null once the conversation is gone, as the baseline does', async () => {
		await db
			.insert(conversation)
			.values({ id: 'conv_recorded_race', userId: OWNER.id, title: 'gone', surface: 'chatbot' });
		await db.insert(message).values({
			id: 'r_a1',
			conversationId: 'conv_recorded_race',
			role: 'assistant',
			content: 'r',
			parts: [settled('call_race', {})],
		});
		const history = [ask, assistantWith('a', [settled('call_race', {})])];
		expect(await readRecordedToolRows('conv_recorded_race', OWNER.id, history)).toHaveLength(1);
		await db.delete(conversation).where(eq(conversation.id, 'conv_recorded_race'));
		await bothReads(history, OWNER.id, 'conv_recorded_race');
		expect(await readRecordedToolRows('conv_recorded_race', OWNER.id, history)).toBeNull();
	});
});

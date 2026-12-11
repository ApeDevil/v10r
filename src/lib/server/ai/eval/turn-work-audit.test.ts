import { writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateEmbedding = vi.fn();
const retrieve = vi.fn();
const getCorpusMap = vi.fn();

const noDocumentRows = {
	select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }),
};

vi.mock('#lib/server/db/index.ts', () => ({ db: noDocumentRows }));
vi.mock('#lib/server/retrieval/index.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/retrieval/index.ts')>()),
	generateEmbedding,
	retrieve,
}));
vi.mock('#lib/server/db/retrieval/queries.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/db/retrieval/queries.ts')>()),
	getCorpusMap,
}));
vi.mock('#lib/server/db/ai/mutations.ts', () => ({ saveTurnTrace: vi.fn() }));

const { CHATBOT_PROFILE } = await import('../profile/chatbot');
const { composeTurn } = await import('../profile/profile');
const { createTurnRecorder } = await import('../trace/recorder');
const { estimateTextTokens } = await import('../budget');
const { CHATBOT_MAX_STEPS } = await import('../config');
const { SYSTEM_DOCS_CANDIDATE_POOL } = await import('../capabilities/project-docs');
const { PARAGRAPH_CHUNK_TARGET } = await import('#lib/server/retrieval/config.ts');

const VECTOR = new Array(1536).fill(0.1);
const QUESTION = 'How does the retrieval pipeline decide which chunks enter the prompt?';
const CHUNK_CHARS = PARAGRAPH_CHUNK_TARGET * 4;

const page = {
	path: '/showcases/ai/chatbot',
	title: 'Chatbot',
	breadcrumb: ['Showcases', 'AI'],
	surface: 'showcase',
} as never;

const fixtureChunks = Array.from({ length: SYSTEM_DOCS_CANDIDATE_POOL }, (_, rank) => ({
	chunkId: `chk_${rank}`,
	documentId: `doc_${rank % 4}`,
	documentTitle: `Retrieval guide ${rank % 4}`,
	content: `${'Passage text about retrieval ranking and context assembly. '.repeat(CHUNK_CHARS / 59)}`.slice(
		0,
		CHUNK_CHARS,
	),
	score: 1 - rank / 100,
	tier: 1 as const,
	resourceKey: null,
}));

async function compose(userMsgText: string, pageContext: unknown = null) {
	const recorder = createTurnRecorder({
		conversationId: 'conv-audit',
		messageId: 'msg-audit',
		surface: 'chatbot',
		requestId: 'req-audit',
		userId: 'user-audit',
		t0: performance.now(),
	});
	const composition = await composeTurn(
		CHATBOT_PROFILE,
		{
			userId: 'user-audit',
			userMsgText,
			locale: 'en',
			authCeiling: null,
			hasTools: true,
			toolsCooled: false,
			pageContext: pageContext as never,
			scopes: [],
		},
		recorder,
	);
	return { composition, recorder };
}

const chars = (value: unknown) => JSON.stringify(value).length;

async function measure(userMsgText: string, pageContext: unknown = null) {
	const { composition, recorder } = await compose(userMsgText, pageContext);
	const trace = recorder.trace();
	const stableChars = composition.blocks.filter((b) => b.stable).reduce((sum, b) => sum + b.chars, 0);
	const toolDefinitionChars = chars(trace.toolset ?? []);
	const downstreamEmbeds = retrieve.mock.calls.filter(([, options]) => !options.queryEmbedding).length;

	const docsTool = composition.tools.search_project_docs as unknown as {
		execute(input: { query: string }, context: { toolCallId: string; messages: [] }): Promise<unknown>;
	};
	const callsBefore = retrieve.mock.calls.length;
	const sameQuestionResult = await docsTool.execute({ query: userMsgText }, { toolCallId: 'call_1', messages: [] });
	const sameQuestionRetrieves = retrieve.mock.calls.length - callsBefore;
	const toolRoundTripChars = chars({ query: userMsgText }) + chars(sameQuestionResult);

	const baseInputChars = composition.systemPrompt.length + toolDefinitionChars + userMsgText.length;
	const stepInputChars = Array.from(
		{ length: CHATBOT_MAX_STEPS },
		(_, step) => baseInputChars + step * toolRoundTripChars,
	);
	return {
		embedCalls: generateEmbedding.mock.calls.length + downstreamEmbeds,
		retrieveCalls: callsBefore,
		blocks: composition.blocks.map((b) => ({ id: b.id, chars: b.chars, stable: b.stable })),
		systemPromptChars: composition.systemPrompt.length,
		stableSystemChars: stableChars,
		toolCount: (trace.toolset ?? []).length,
		toolDefinitionChars,
		baseInputChars,
		baseInputTokensEstimate: estimateTextTokens('x'.repeat(baseInputChars)),
		sameQuestionToolRetrieves: sameQuestionRetrieves,
		toolRoundTripChars,
		stepInputChars,
		turnInputCharsAtMaxSteps: stepInputChars.reduce((sum, c) => sum + c, 0),
		resentBaseShareAtMaxSteps:
			(baseInputChars * (CHATBOT_MAX_STEPS - 1)) / stepInputChars.reduce((sum, c) => sum + c, 0),
		snapshotBytes: chars(recorder.snapshot()),
		persistedStableBytesPerTurn: chars(trace.blocks?.filter((b) => b.stable) ?? []) + chars(trace.toolset ?? []),
	};
}

describe('chatbot turn work, offline', () => {
	const report: Record<string, unknown> = {};

	beforeEach(() => {
		vi.clearAllMocks();
		generateEmbedding.mockResolvedValue(VECTOR);
		getCorpusMap.mockResolvedValue(null);
		retrieve.mockResolvedValue({ chunks: fixtureChunks, entities: [], tierUsed: [1], durationMs: 0 });
	});

	it('a greeting embeds and retrieves nothing but still sends the whole tool-bearing prompt', async () => {
		const greeting = await measure('hi');
		report.greeting = greeting;
		expect(greeting.embedCalls).toBe(0);
		expect(greeting.retrieveCalls).toBe(0);
		expect(greeting.systemPromptChars).toBeGreaterThan(0);
	});

	it('a real question embeds once, and the same-question docs tool call reuses the lane', async () => {
		const question = await measure(QUESTION);
		report.question = question;
		expect(question.embedCalls).toBe(1);
		expect(question.retrieveCalls).toBe(1);
		expect(question.sameQuestionToolRetrieves).toBe(0);
	});

	it('a page-seeded question embeds its own query once and a docs tool call on the bare message reuses that retrieval', async () => {
		const seeded = await measure('How does this page work?', page);
		report.pageSeeded = seeded;
		expect(seeded.embedCalls).toBe(1);
		expect(seeded.sameQuestionToolRetrieves).toBe(0);
	});

	it('every step resends the stable prefix', async () => {
		const question = report.question as Awaited<ReturnType<typeof measure>>;
		expect(question.stepInputChars[CHATBOT_MAX_STEPS - 1]).toBeGreaterThan(question.stepInputChars[0]);
		expect(question.stableSystemChars).toBeLessThanOrEqual(question.systemPromptChars);
		const out = process.env.AI_WORK_AUDIT_OUT;
		if (out)
			writeFileSync(
				out,
				`${JSON.stringify({ maxSteps: CHATBOT_MAX_STEPS, chunkChars: CHUNK_CHARS, ...report }, null, 2)}\n`,
			);
	});
});

import { readUIMessageStream, type UIMessage, type UIMessageChunk } from 'ai';
import { describe, expect, it, vi } from 'vitest';
import type { TurnTraceSnapshot } from '#lib/types/turn-trace.ts';

const getCorpusMap = vi.fn();

vi.mock('#lib/server/db/index.ts', () => ({
	db: { select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }) },
}));
vi.mock('#lib/server/retrieval/index.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/retrieval/index.ts')>()),
	generateEmbedding: vi.fn(async () => new Array(1536).fill(0.1)),
	retrieve: vi.fn(async () => ({
		chunks: Array.from({ length: 12 }, (_, rank) => ({
			chunkId: `chk_${rank}`,
			documentId: `doc_${rank % 4}`,
			documentTitle: `Retrieval guide ${rank % 4}`,
			content: 'Passage text about retrieval ranking and context assembly. '.repeat(20),
			score: 1 - rank / 100,
			tier: 1 as const,
			resourceKey: null,
		})),
		entities: [],
		tierUsed: [1],
		durationMs: 0,
	})),
}));
vi.mock('#lib/server/db/retrieval/queries.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/server/db/retrieval/queries.ts')>()),
	getCorpusMap,
}));
vi.mock('#lib/server/db/ai/mutations.ts', () => ({ saveTurnTrace: vi.fn() }));

const { CHATBOT_PROFILE } = await import('../profile/chatbot');
const { composeTurn } = await import('../profile/profile');
const { createTurnRecorder } = await import('./recorder');
const { createSnapshotFrames } = await import('./snapshot-frames');

/** What the AI SDK client holds on the message after reading these metadata frames. */
async function clientTrace(frames: unknown[]): Promise<unknown> {
	const stream = new ReadableStream<UIMessageChunk>({
		start(controller) {
			controller.enqueue({ type: 'start', messageId: 'msg-client' });
			for (const trace of frames) controller.enqueue({ type: 'message-metadata', messageMetadata: { trace } });
			controller.close();
		},
	});
	let message: UIMessage | undefined;
	for await (const read of readUIMessageStream({ stream })) message = read;
	return (message?.metadata as { trace?: unknown } | undefined)?.trace;
}

/**
 * The snapshots one three-step chatbot turn flushes, one per burst the orchestrator would
 * write: composition, attempt and first call, first token, a tool round trip, the second and
 * third calls, citations and the closing outcome.
 */
async function turnSnapshots(): Promise<TurnTraceSnapshot[]> {
	getCorpusMap.mockResolvedValue({ id: 'map_docs', title: 'Docs', body: 'v10r map. '.repeat(150) });
	const recorder = createTurnRecorder({
		conversationId: 'conv-frames',
		messageId: 'msg-frames',
		surface: 'chatbot',
		requestId: 'req-frames',
		userId: 'user-frames',
		t0: performance.now(),
	});
	const snapshots: TurnTraceSnapshot[] = [];
	const burst = () => snapshots.push(recorder.snapshot());

	const composition = await composeTurn(
		CHATBOT_PROFILE,
		{
			userId: 'user-frames',
			userMsgText: 'How does hybrid retrieval rank chunks?',
			locale: 'en',
			authCeiling: null,
			hasTools: true,
			toolsCooled: false,
			pageContext: null,
			scopes: [],
		},
		recorder,
	);
	recorder.timing({ preStreamMs: 40 });
	recorder.history([{ role: 'user', content: 'How does hybrid retrieval rank chunks?' }], 0);
	burst();

	const request = {
		systemHash: 'sys:frames',
		blockIds: composition.blocks.map((b) => b.id),
		historyCount: 1,
		toolsOffered: Object.keys(composition.tools),
	};
	recorder.attemptStart({ providerId: 'google', modelId: 'gemini-2.5-flash' });
	recorder.callStart({ request, providerId: 'google', modelId: 'gemini-2.5-flash' });
	burst();
	recorder.firstToken();
	burst();
	recorder.tool({
		toolCallId: 'call_1',
		toolName: 'search_catalog',
		input: { query: 'retrieval' },
		output: { rows: [] },
		durationMs: 12,
	});
	recorder.callEnd({
		stepIndex: 0,
		usage: { inputTokens: 8_400, outputTokens: 40 } as never,
		finishReason: 'tool-calls',
		toolCalls: [{ toolCallId: 'call_1', toolName: 'search_catalog' }],
	});
	burst();
	for (const step of [1, 2]) {
		recorder.callStart({ request: { ...request, historyCount: 1 + step * 2, toolResultIds: ['call_1'] } });
		burst();
		recorder.firstToken();
		recorder.callEnd({
			stepIndex: step,
			usage: { inputTokens: 8_600, outputTokens: 300 } as never,
			finishReason: step === 2 ? 'stop' : 'tool-calls',
			textChars: 900,
		});
		burst();
	}
	recorder.attemptEnd('ok', { contentParts: 2 });
	recorder.citations([]);
	recorder.timing({ generateMs: 2_100 });
	recorder.outcome('ok');
	burst();
	return snapshots;
}

describe('createSnapshotFrames', () => {
	it('leaves the client holding the whole snapshot after every frame, as full frames would', async () => {
		const snapshots = await turnSnapshots();
		const next = createSnapshotFrames();
		const frames = snapshots.map((snapshot) => next(snapshot));
		const written = frames.filter((frame) => frame !== null);

		for (let i = 1; i <= snapshots.length; i++) {
			const deltasSoFar = frames.slice(0, i).filter((frame) => frame !== null);
			expect(await clientTrace(deltasSoFar)).toEqual(await clientTrace(snapshots.slice(0, i)));
		}
		expect(await clientTrace(written)).toEqual(JSON.parse(JSON.stringify(snapshots.at(-1))));

		const fullBytes = snapshots.reduce((sum, s) => sum + JSON.stringify(s).length, 0);
		const frameBytes = written.reduce((sum, f) => sum + JSON.stringify(f).length, 0);
		expect(frameBytes).toBeLessThan(fullBytes / 2);
		const out = process.env.AI_TRACE_FRAMES_OUT;
		if (out) {
			const { writeFileSync } = await import('node:fs');
			writeFileSync(
				out,
				`${JSON.stringify(
					{
						bursts: snapshots.length,
						framesWritten: written.length,
						fullBytes,
						frameBytes,
						perBurst: snapshots.map((s, i) => ({
							full: JSON.stringify(s).length,
							frame: frames[i] === null ? 0 : JSON.stringify(frames[i]).length,
							keys: frames[i] === null ? [] : Object.keys(frames[i] as object),
						})),
					},
					null,
					2,
				)}\n`,
			);
		}
	});

	it('writes the first snapshot whole and nothing for a burst that changed no key', async () => {
		const [first] = await turnSnapshots();
		const next = createSnapshotFrames();
		expect(next(first)).toEqual(JSON.parse(JSON.stringify(first)));
		expect(next(structuredClone(first))).toBeNull();
	});

	it('sends a key that turned null, and a nested object whole when one of its fields changed', () => {
		const base = { messageId: 'm', timings: { preStreamMs: 1 }, proposalId: 'p' } as unknown as TurnTraceSnapshot;
		const next = createSnapshotFrames();
		next(base);
		expect(next({ ...base, timings: { preStreamMs: 1, generateMs: 9 }, proposalId: null } as never)).toEqual({
			timings: { preStreamMs: 1, generateMs: 9 },
			proposalId: null,
		});
	});
});

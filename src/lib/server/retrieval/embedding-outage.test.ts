import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type OutageServer, startOutageServer } from '#lib/server/test/outage-server.fixture.ts';
import { DOCUMENT_EMBEDDING_ATTEMPT_MS, QUERY_EMBEDDING_BUDGET_MS } from './config';

vi.mock('#lib/server/ai/index.ts', () => ({
	loadEmbeddingConnection: async () => ({ apiKey: 'outage-key' }),
	estimateTextTokens: (text: string) => text.length,
	reserveTokens: async () => ({ admitted: true, reservation: { settle: async () => {} } }),
	EMBEDDING_UNAVAILABLE_MESSAGES: {},
}));
vi.mock('#lib/server/ai/provider-usage.ts', () => ({ incrEmbeddingCalls: vi.fn() }));

const { generateEmbedding, generateEmbeddings } = await import('./embed');
const { RetrievalError } = await import('./errors');

const SHORT_WAIT_MS = 100;
const budget = { budgetId: 'user-1' };
let provider: OutageServer;
const granted: number[] = [];

beforeAll(async () => {
	provider = await startOutageServer((request, response) => {
		const batch = request.url?.includes('batchEmbedContents');
		const body = batch ? { embeddings: [{ values: [1] }, { values: [2] }] } : { embedding: { values: [1] } };
		response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
	});
});

afterAll(() => provider.close());

beforeEach(() => {
	const send = fetch;
	vi.stubGlobal('fetch', (url: string, init?: RequestInit) => send(provider.origin + new URL(url).pathname, init));
	const timeout = AbortSignal.timeout.bind(AbortSignal);
	vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
		granted.push(ms);
		return timeout(SHORT_WAIT_MS);
	});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	provider.recover();
	provider.arrivals.length = 0;
	granted.length = 0;
});

describe('embedding provider outage', () => {
	it.each([
		'reset',
		'silent',
		'stalled-body',
		'overloaded',
	] as const)('%s: a query fails once inside its budget, and the next one succeeds', async (mode) => {
		provider.fail(mode);
		await expect(generateEmbedding('q', budget)).rejects.toBeInstanceOf(RetrievalError);
		expect(granted).toEqual([QUERY_EMBEDDING_BUDGET_MS]);
		expect(provider.arrivals).toHaveLength(1);

		provider.recover();
		expect(await generateEmbedding('q', budget)).toEqual([1]);
	});

	it('bounds a document batch the same way', async () => {
		provider.fail('silent');
		await expect(generateEmbeddings(['a', 'b'], budget)).rejects.toBeInstanceOf(RetrievalError);
		expect(granted).toEqual([DOCUMENT_EMBEDDING_ATTEMPT_MS]);
		expect(provider.arrivals).toHaveLength(1);

		provider.recover();
		expect(await generateEmbeddings(['a', 'b'], budget)).toEqual([[1], [2]]);
	});
});

/**
 * Codex review of 121c8eb (#38): an anonymous showcase's retrieval is optional work end to end.
 * When a configured Redis cannot be reached, its query embedding is refused before any provider
 * call, and spends none of the outage allowance kept for required work. With the shared budget
 * reachable it embeds as before. Runs `retrieve`, `embed.ts` and the real `budget.ts`; Redis,
 * the embedding provider and the search tiers are fakes, so nothing leaves the process.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
	const counts = new Map<string, number>();
	const ops: Array<() => unknown> = [];
	const state = { down: false };
	const chain = {
		incrby: vi.fn((key: string, n: number) => {
			ops.push(() => {
				const v = (counts.get(key) ?? 0) + n;
				counts.set(key, v);
				return v;
			});
			return chain;
		}),
		decrby: vi.fn((key: string, n: number) => {
			ops.push(() => {
				const v = (counts.get(key) ?? 0) - n;
				counts.set(key, v);
				return v;
			});
			return chain;
		}),
		expire: vi.fn(() => {
			ops.push(() => 1);
			return chain;
		}),
		exec: vi.fn(async () => {
			const queued = ops.splice(0);
			if (state.down) throw new Error('ERR max requests limit exceeded');
			return queued.map((op) => op());
		}),
	};
	return {
		counts,
		state,
		redis: { mget: vi.fn(async () => []), pipeline: vi.fn(() => chain) },
		embed: vi.fn(async () => ({ embedding: [0.1, 0.2], usage: { tokens: 3 } })),
	};
});

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: fake.redis }));
vi.mock('#lib/server/ai/index.ts', async () => {
	const budget = await import('#lib/server/ai/budget.ts');
	return {
		estimateTextTokens: budget.estimateTextTokens,
		reserveTokens: budget.reserveTokens,
		loadEmbeddingConnection: async () => ({ apiKey: 'test-key' }),
		EMBEDDING_UNAVAILABLE_MESSAGES: { no_key: 'no key', disabled: 'disabled', undecryptable: 'undecryptable' },
	};
});
vi.mock('ai', () => ({ embed: fake.embed, embedMany: vi.fn() }));
vi.mock('@ai-sdk/google', () => ({ createGoogle: () => ({ embedding: () => ({}) }) }));
vi.mock('#lib/server/ai/provider-usage.ts', () => ({ incrEmbeddingCalls: vi.fn() }));
vi.mock('./tiers/contextual', () => ({ searchContextual: vi.fn(async () => []) }));
vi.mock('./tiers/parent-child', () => ({ searchParentChild: vi.fn(async () => []) }));
vi.mock('./tiers/graph', () => ({ searchGraph: vi.fn(async () => []), getGraphEntities: vi.fn(async () => []) }));

const { clearLocalSpend, reserveTokens } = await import('#lib/server/ai/budget.ts');
const { OUTAGE_INSTANCE_TOKEN_CAP } = await import('#lib/server/ai/config.ts');
const { retrieve } = await import('./index');
const { RetrievalError } = await import('./errors');

/** What the showcase cycle asks of `retrieve` (`showcases/cycle/ai-handlers.ts`). */
const showcase = { userId: 'anonymous', budgetId: 'anonymous', optional: true, tiers: [1] as const, maxChunks: 3 };

beforeEach(() => {
	vi.clearAllMocks();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	fake.counts.clear();
	fake.state.down = false;
	clearLocalSpend();
});

describe('the anonymous showcase query embedding', () => {
	it('is refused with zero provider calls when the shared budget cannot be read', async () => {
		fake.state.down = true;
		await expect(retrieve('what is a heat pump?', { ...showcase, tiers: [1] })).rejects.toBeInstanceOf(RetrievalError);
		expect(fake.embed).not.toHaveBeenCalled();

		// The outage allowance kept for required work is untouched.
		expect((await reserveTokens('user-1', OUTAGE_INSTANCE_TOKEN_CAP)).admitted).toBe(true);
	});

	it('embeds and is charged as before when the shared budget is reachable', async () => {
		await retrieve('what is a heat pump?', { ...showcase, tiers: [1] });
		expect(fake.embed).toHaveBeenCalledTimes(1);
		expect(fake.counts.get(`ai:budget:anonymous:${new Date().toISOString().slice(0, 10)}`)).toBe(3);
	});

	it('leaves required retrieval (a chat turn) running on the outage allowance', async () => {
		fake.state.down = true;
		await retrieve('what is a heat pump?', { userId: 'user-1', budgetId: 'user-1', tiers: [1] });
		expect(fake.embed).toHaveBeenCalledTimes(1);
	});
});

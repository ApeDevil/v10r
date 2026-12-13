import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const redis = vi.hoisted(() => ({ rpush: vi.fn(), ltrim: vi.fn(), llen: vi.fn(), lrange: vi.fn() }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis, redisSuspendedUntil: () => null }));
vi.mock('#lib/server/db/analytics/bot-mutations.ts', () => ({ insertBotHits: vi.fn() }));
vi.mock('./bot-verification', () => ({ verifyBotIdentity: vi.fn(async () => 'unchecked') }));
vi.mock('./bot-ranges', () => ({ publishedBotRanges: vi.fn() }));

import { type BotHitInput, bufferBotHit, resetBotHitWriteBudget } from './bot-hit-buffer.ts';
import {
	BOT_HIT_BUFFER_CAP,
	BOT_HIT_FULL_BACKLOG_INTERVAL_MS,
	BOT_HIT_PENDING_CAP,
	BOT_HIT_WRITE_INTERVAL_MS,
} from './config.ts';

const hit: BotHitInput = {
	identity: { family: 'gptbot', category: 'ai_training' } as BotHitInput['identity'],
	ip: '203.0.113.7',
	route: '/ontology/[id]',
	path: '/ontology/agentic-architecture',
	agentSurface: false,
	status: 200,
};

describe('bot-hit buffer write budget', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
		resetBotHitWriteBudget();
		redis.rpush.mockReset().mockResolvedValue(1);
		redis.ltrim.mockReset().mockResolvedValue('OK');
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('writes a lone hit at once', async () => {
		await bufferBotHit(hit);
		expect(redis.rpush).toHaveBeenCalledTimes(1);
		expect(redis.rpush.mock.calls[0]).toHaveLength(2);
	});

	it('spends one command per interval and folds repeated hits into one counted entry', async () => {
		for (let n = 0; n < 5_000; n++) await bufferBotHit(hit);
		expect(redis.rpush).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(BOT_HIT_WRITE_INTERVAL_MS);
		await bufferBotHit(hit);
		expect(redis.rpush).toHaveBeenCalledTimes(2);
		const [, ...entries] = redis.rpush.mock.calls[1];
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ family: 'gptbot', route: '/ontology/[id]', path: null, hits: 5_000 });
		expect(console.warn).not.toHaveBeenCalled();
	});

	it('drops and counts only hits on keys past the per-interval key cap', async () => {
		await bufferBotHit(hit);
		const extra = 5;
		for (let n = 0; n < BOT_HIT_PENDING_CAP + extra; n++) await bufferBotHit({ ...hit, status: 400 + (n % 200) });
		vi.advanceTimersByTime(BOT_HIT_WRITE_INTERVAL_MS);
		await bufferBotHit({ ...hit, status: 400 });
		expect(redis.rpush.mock.calls[1]).toHaveLength(1 + BOT_HIT_PENDING_CAP);
		expect(console.warn).toHaveBeenCalledWith(expect.stringContaining(`${extra} hits not recorded`));
	});

	it('writes rarely once the backlog is full', async () => {
		redis.rpush.mockResolvedValue(BOT_HIT_BUFFER_CAP + 3);
		await bufferBotHit(hit);
		expect(redis.ltrim).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(BOT_HIT_WRITE_INTERVAL_MS * 2);
		await bufferBotHit(hit);
		expect(redis.rpush).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(BOT_HIT_FULL_BACKLOG_INTERVAL_MS);
		await bufferBotHit(hit);
		expect(redis.rpush).toHaveBeenCalledTimes(2);
	});

	it('keeps answering when Redis fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		redis.rpush.mockRejectedValue(new Error('ERR max requests limit exceeded'));
		await expect(bufferBotHit(hit)).resolves.toBeUndefined();
	});
});
